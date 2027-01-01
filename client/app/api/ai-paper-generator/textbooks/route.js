import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Book, DigitalTextbook, TextbookChapter } from '@/lib/models';
import {
  authorizeAiPaperRequest,
  getModuleSettings,
  getTeacherAcademicScope,
  isSubjectOrClassAllowedForTeacher
} from '@/lib/aiPaperAuth';
import {
  computeBufferSha256,
  storeTextbookPdf,
  removeTextbookPdf
} from '@/lib/storageAdapter';
import {
  validatePdfUpload,
  extractPagesFromPdfBuffer,
  detectChaptersFromPages
} from '@/lib/pdfChapterExtractor';

export const dynamic = 'force-dynamic';

const escapeRegex = (val = '') => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function GET(req) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const search = String(searchParams.get('search') || '').trim();
    const subject = String(searchParams.get('subject') || '').trim();
    const className = String(searchParams.get('className') || '').trim();
    const status = String(searchParams.get('status') || '').trim();
    const bookId = String(searchParams.get('bookId') || '').trim();

    const query = {};
    if (search) {
      const esc = escapeRegex(search);
      query.$or = [
        { title: { $regex: esc, $options: 'i' } },
        { subject: { $regex: esc, $options: 'i' } },
        { className: { $regex: esc, $options: 'i' } },
        { author: { $regex: esc, $options: 'i' } },
        { publisher: { $regex: esc, $options: 'i' } },
        { bookNo: { $regex: esc, $options: 'i' } },
        { isbnNo: { $regex: esc, $options: 'i' } }
      ];
    }
    if (subject && subject !== 'All') {
      query.subject = { $regex: `^${escapeRegex(subject)}$`, $options: 'i' };
    }
    if (className && className !== 'All') {
      query.className = { $regex: escapeRegex(className), $options: 'i' };
    }
    if (status && status !== 'All') {
      query.processingStatus = status;
    }
    if (bookId && mongoose.Types.ObjectId.isValid(bookId)) {
      query.bookId = bookId;
    }

    const [settings, scope, textbooks] = await Promise.all([
      getModuleSettings(),
      getTeacherAcademicScope(user),
      DigitalTextbook.find(query).sort({ updatedAt: -1 }).lean()
    ]);

    const visibleTextbooks =
      user.role === 'Teacher' && settings.enforceTeacherSubjectAssignment && scope.isRestricted
        ? textbooks.filter(
            (tb) =>
              String(tb.uploadedBy) === String(user._id) ||
              isSubjectOrClassAllowedForTeacher(
                scope,
                { className: tb.className, subject: tb.subject },
                true
              )
          )
        : textbooks;

    return NextResponse.json({
      success: true,
      data: visibleTextbooks
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/textbooks error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to fetch digital textbooks.' },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const settings = await getModuleSettings();

    if (user.role === 'Teacher' && settings.allowTeacherTextbookUpload === false) {
      return NextResponse.json(
        {
          success: false,
          message: 'Textbook uploading is currently restricted to Administrators in module settings.'
        },
        { status: 403 }
      );
    }

    const contentType = req.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { success: false, message: 'Expected multipart/form-data upload with a PDF file.' },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json(
        { success: false, message: 'Please select a valid PDF textbook file to upload.' },
        { status: 400 }
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const maxBytes = (Number(settings.maxPdfSizeMb) || 25) * 1024 * 1024;

    const validation = validatePdfUpload({
      buffer,
      fileName: file.name || '',
      mimeType: file.type || '',
      maxBytes
    });
    if (!validation.valid) {
      return NextResponse.json({ success: false, message: validation.error }, { status: 400 });
    }

    const rawBookId = String(formData.get('bookId') || '').trim();
    const replaceExisting = String(formData.get('replaceExisting') || 'false') === 'true';

    let linkedBook = null;
    if (rawBookId && rawBookId !== 'NEW') {
      if (!mongoose.Types.ObjectId.isValid(rawBookId)) {
        return NextResponse.json(
          { success: false, message: 'Invalid Library Book ID selected.' },
          { status: 400 }
        );
      }
      linkedBook = await Book.findById(rawBookId);
      if (!linkedBook) {
        return NextResponse.json(
          { success: false, message: 'Selected Library Book does not exist.' },
          { status: 404 }
        );
      }
    }

    const title = String(formData.get('title') || linkedBook?.title || '').trim();
    const subject = String(formData.get('subject') || linkedBook?.subject || '').trim();
    const className = String(formData.get('className') || linkedBook?.className || '').trim();
    const categoryId = String(formData.get('categoryId') || linkedBook?.categoryId || '').trim();
    const category = String(formData.get('category') || linkedBook?.category || 'Textbook').trim();
    const author = String(formData.get('author') || linkedBook?.author || '').trim();
    const publisher = String(formData.get('publisher') || linkedBook?.publisher || '').trim();
    const bookNo = String(formData.get('bookNo') || linkedBook?.bookNo || '').trim();
    const isbnNo = String(formData.get('isbnNo') || linkedBook?.isbnNo || '').trim();
    const academicSession = String(formData.get('academicSession') || '').trim();
    const edition = String(formData.get('edition') || '').trim();
    const language = ['English', 'Urdu', 'Bilingual'].includes(String(formData.get('language') || ''))
      ? String(formData.get('language'))
      : 'English';

    if (!title || !subject) {
      return NextResponse.json(
        { success: false, message: 'Textbook Title and Subject are required.' },
        { status: 400 }
      );
    }

    if (user.role === 'Teacher' && settings.enforceTeacherSubjectAssignment) {
      const scope = await getTeacherAcademicScope(user);
      if (!isSubjectOrClassAllowedForTeacher(scope, { className, subject }, true)) {
        return NextResponse.json(
          {
            success: false,
            message: `You are not assigned to upload textbooks for ${subject}${className ? ` (${className})` : ''}.`
          },
          { status: 403 }
        );
      }
    }

    const fileSha256 = computeBufferSha256(buffer);

    // Prevent duplicate PDF uploads unless explicitly replacing
    const existingByHash = await DigitalTextbook.findOne({ fileSha256 }).lean();
    if (existingByHash && !replaceExisting) {
      return NextResponse.json(
        {
          success: false,
          isDuplicate: true,
          existingTextbookId: existingByHash._id,
          message: `This exact PDF file is already uploaded as "${existingByHash.title}" (${existingByHash.subject}).`
        },
        { status: 409 }
      );
    }

    if (linkedBook) {
      const existingForBook = await DigitalTextbook.findOne({ bookId: linkedBook._id });
      if (existingForBook && !replaceExisting) {
        return NextResponse.json(
          {
            success: false,
            isDuplicate: true,
            existingTextbookId: existingForBook._id,
            message: `Library book "${linkedBook.title}" already has an attached digital PDF. Enable "Replace Existing PDF" or use Replace from the textbook list.`
          },
          { status: 409 }
        );
      }
      if (existingForBook && replaceExisting) {
        await removeTextbookPdf(existingForBook).catch(() => null);
        await TextbookChapter.deleteMany({ textbookId: existingForBook._id });
        await DigitalTextbook.findByIdAndDelete(existingForBook._id);
      }
    } else {
      // Automatically create and link a corresponding Book record in Stoofi's existing Library catalog
      linkedBook = await Book.create({
        title,
        categoryId,
        category,
        subject,
        className,
        bookNo: bookNo || `DTB-${Date.now().toString().slice(-5)}`,
        isbnNo,
        publisher,
        author,
        quantity: 1,
        price: 0,
        description: `Digital Textbook linked with AI Paper Generator${className ? ` (${className})` : ''}`
      });
    }

    // Store binary in Cloudflare R2 or persistent MongoDB GridFS
    const stored = await storeTextbookPdf({
      buffer,
      fileName: file.name || `${title}.pdf`,
      contentType: 'application/pdf',
      metadata: {
        bookId: String(linkedBook._id),
        title,
        subject,
        className,
        uploadedBy: String(user._id)
      }
    });

    const uploaderName =
      user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username || user.role;

    const textbook = await DigitalTextbook.create({
      bookId: linkedBook._id,
      title,
      subject,
      className,
      category,
      author,
      publisher,
      bookNo: bookNo || linkedBook.bookNo || '',
      isbnNo: isbnNo || linkedBook.isbnNo || '',
      academicSession,
      edition,
      language,
      fileName: file.name || `${title}.pdf`,
      fileSizeBytes: buffer.length,
      mimeType: 'application/pdf',
      fileSha256,
      storageProvider: stored.storageProvider,
      storageKey: stored.storageKey,
      storageBucket: stored.storageBucket,
      gridFsFileId: stored.gridFsFileId,
      processingStatus: 'Processing',
      uploadedBy: user._id,
      uploadedByName: uploaderName,
      uploadedByRole: user.role
    });

    // Link back on Library Book record
    await Book.findByIdAndUpdate(linkedBook._id, {
      $set: {
        hasDigitalTextbook: true,
        digitalTextbookId: textbook._id,
        ...(className && !linkedBook.className ? { className } : {})
      }
    });

    // Extract readable text and detect chapters
    let createdChapters = [];
    try {
      const extraction = await extractPagesFromPdfBuffer(buffer);

      if (extraction.isScannedOrEmpty) {
        textbook.processingStatus = 'Failed';
        textbook.ocrRequired = true;
        textbook.ocrStatus = 'Pending';
        textbook.totalPages = extraction.totalPages;
        textbook.totalCharacters = extraction.totalCharacters;
        textbook.chaptersCount = 0;
        textbook.processingError =
          'Scanned or image-based PDF detected: very little machine-readable text could be extracted. Use "Run AI Vision OCR" or upload a text-searchable PDF.';
        await textbook.save();
      } else {
        const detectedChapters = detectChaptersFromPages(extraction.pages);

        if (detectedChapters.length > 0) {
          const docsToInsert = detectedChapters.map((ch) => ({
            ...ch,
            textbookId: textbook._id,
            bookId: linkedBook._id
          }));
          createdChapters = await TextbookChapter.insertMany(docsToInsert);
        }

        textbook.processingStatus = 'Completed';
        textbook.processingError = '';
        textbook.ocrRequired = false;
        textbook.ocrStatus = 'NotNeeded';
        textbook.extractionMethod = 'pdf-text-layer';
        textbook.totalPages = extraction.totalPages;
        textbook.totalCharacters = extraction.totalCharacters;
        textbook.chaptersCount = createdChapters.length;
        textbook.processedAt = new Date();
        await textbook.save();
      }
    } catch (procErr) {
      textbook.processingStatus = 'Failed';
      textbook.processingError = procErr.message || 'PDF text extraction failed.';
      await textbook.save();
    }

    const chapterSummaries = createdChapters.map((c) => ({
      _id: c._id,
      chapterNumber: c.chapterNumber,
      chapterLabel: c.chapterLabel,
      title: c.title,
      startPage: c.startPage,
      endPage: c.endPage,
      summary: c.summary,
      keyTopics: c.keyTopics,
      characterCount: c.characterCount,
      wordCount: c.wordCount
    }));

    return NextResponse.json(
      {
        success: true,
        message:
          textbook.processingStatus === 'Completed'
            ? `Textbook uploaded and ${chapterSummaries.length} chapter(s) extracted successfully.`
            : textbook.processingError || 'Textbook uploaded, but text extraction requires attention.',
        data: {
          textbook,
          chapters: chapterSummaries
        }
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/ai-paper-generator/textbooks error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to upload digital textbook.' },
      { status: 500 }
    );
  }
}
