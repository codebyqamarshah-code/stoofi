import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Book, DigitalTextbook, TextbookChapter } from '@/lib/models';
import {
  authorizeAiPaperRequest,
  canModifyTextbookRecord,
  getModuleSettings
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

export async function GET(req, { params }) {
  const { error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid textbook ID.' }, { status: 400 });
    }

    const textbook = await DigitalTextbook.findById(id).lean();
    if (!textbook) {
      return NextResponse.json({ success: false, message: 'Digital textbook not found.' }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const includeText = searchParams.get('includeText') === 'true';

    const chapterProjection = includeText ? '-chunks' : '-fullText -chunks';
    const chapters = await TextbookChapter.find({ textbookId: id })
      .select(chapterProjection)
      .sort({ chapterNumber: 1, startPage: 1 })
      .lean();

    return NextResponse.json({
      success: true,
      data: {
        textbook,
        chapters
      }
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/textbooks/[id] error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to fetch textbook details.' },
      { status: 500 }
    );
  }
}

export async function PUT(req, { params }) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid textbook ID.' }, { status: 400 });
    }

    const textbook = await DigitalTextbook.findById(id);
    if (!textbook) {
      return NextResponse.json({ success: false, message: 'Digital textbook not found.' }, { status: 404 });
    }

    if (!canModifyTextbookRecord(user, textbook)) {
      return NextResponse.json(
        { success: false, message: 'Access denied. You cannot modify a textbook uploaded by another user.' },
        { status: 403 }
      );
    }

    const contentType = req.headers.get('content-type') || '';

    // Case 1: Replace PDF file (+ optional metadata) via multipart/form-data
    if (contentType.includes('multipart/form-data')) {
      const settings = await getModuleSettings();
      const formData = await req.formData();
      const file = formData.get('file');

      if (formData.get('title')) textbook.title = String(formData.get('title')).trim();
      if (formData.get('subject')) textbook.subject = String(formData.get('subject')).trim();
      if (formData.get('className') !== null) textbook.className = String(formData.get('className') || '').trim();
      if (formData.get('author') !== null) textbook.author = String(formData.get('author') || '').trim();
      if (formData.get('publisher') !== null) textbook.publisher = String(formData.get('publisher') || '').trim();
      if (formData.get('language')) textbook.language = String(formData.get('language')).trim();

      if (file && typeof file.arrayBuffer === 'function' && file.size > 0) {
        const buffer = Buffer.from(await file.arrayBuffer());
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

        // Remove previous binary object
        await removeTextbookPdf(textbook).catch(() => null);

        const stored = await storeTextbookPdf({
          buffer,
          fileName: file.name || textbook.fileName,
          contentType: 'application/pdf',
          metadata: {
            bookId: String(textbook.bookId),
            title: textbook.title,
            subject: textbook.subject,
            replacedBy: String(user._id)
          }
        });

        textbook.fileName = file.name || textbook.fileName;
        textbook.fileSizeBytes = buffer.length;
        textbook.fileSha256 = computeBufferSha256(buffer);
        textbook.storageProvider = stored.storageProvider;
        textbook.storageKey = stored.storageKey;
        textbook.storageBucket = stored.storageBucket;
        textbook.gridFsFileId = stored.gridFsFileId;
        textbook.processingStatus = 'Processing';
        await textbook.save();

        await TextbookChapter.deleteMany({ textbookId: textbook._id });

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
              'Scanned or image-based PDF detected: very little machine-readable text could be extracted.';
          } else {
            const detected = detectChaptersFromPages(extraction.pages);
            if (detected.length > 0) {
              await TextbookChapter.insertMany(
                detected.map((ch) => ({
                  ...ch,
                  textbookId: textbook._id,
                  bookId: textbook.bookId
                }))
              );
            }
            textbook.processingStatus = 'Completed';
            textbook.processingError = '';
            textbook.ocrRequired = false;
            textbook.ocrStatus = 'NotNeeded';
            textbook.extractionMethod = 'pdf-text-layer';
            textbook.totalPages = extraction.totalPages;
            textbook.totalCharacters = extraction.totalCharacters;
            textbook.chaptersCount = detected.length;
            textbook.processedAt = new Date();
          }
        } catch (procErr) {
          textbook.processingStatus = 'Failed';
          textbook.processingError = procErr.message || 'PDF processing failed.';
        }
      }

      await textbook.save();
      await Book.findByIdAndUpdate(textbook.bookId, {
        $set: {
          title: textbook.title,
          subject: textbook.subject,
          className: textbook.className,
          author: textbook.author,
          publisher: textbook.publisher
        }
      }).catch(() => null);

      const chapters = await TextbookChapter.find({ textbookId: textbook._id })
        .select('-fullText -chunks')
        .sort({ chapterNumber: 1 })
        .lean();

      return NextResponse.json({
        success: true,
        message: 'Digital textbook updated successfully.',
        data: { textbook, chapters }
      });
    }

    // Case 2: JSON metadata update
    const body = await req.json();
    const editableFields = [
      'title',
      'subject',
      'className',
      'category',
      'author',
      'publisher',
      'bookNo',
      'isbnNo',
      'academicSession',
      'edition',
      'language'
    ];
    for (const key of editableFields) {
      if (body[key] !== undefined) {
        textbook[key] = String(body[key] || '').trim();
      }
    }
    await textbook.save();

    await Book.findByIdAndUpdate(textbook.bookId, {
      $set: {
        title: textbook.title,
        subject: textbook.subject,
        className: textbook.className,
        author: textbook.author,
        publisher: textbook.publisher
      }
    }).catch(() => null);

    return NextResponse.json({
      success: true,
      message: 'Textbook metadata updated successfully.',
      data: textbook
    });
  } catch (err) {
    console.error('PUT /api/ai-paper-generator/textbooks/[id] error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to update digital textbook.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req, { params }) {
  const { user, error } = await authorizeAiPaperRequest(req, { requireCanDelete: true });
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid textbook ID.' }, { status: 400 });
    }

    const textbook = await DigitalTextbook.findById(id);
    if (!textbook) {
      return NextResponse.json({ success: false, message: 'Digital textbook not found.' }, { status: 404 });
    }

    if (!canModifyTextbookRecord(user, textbook)) {
      return NextResponse.json(
        { success: false, message: 'Access denied. You cannot delete a textbook uploaded by another user.' },
        { status: 403 }
      );
    }

    await removeTextbookPdf(textbook).catch(() => null);
    await TextbookChapter.deleteMany({ textbookId: textbook._id });

    if (textbook.bookId) {
      await Book.findByIdAndUpdate(textbook.bookId, {
        $set: {
          hasDigitalTextbook: false,
          digitalTextbookId: null
        }
      }).catch(() => null);
    }

    await DigitalTextbook.findByIdAndDelete(id);

    return NextResponse.json({
      success: true,
      message: 'Digital textbook PDF and extracted chapters removed successfully (Library catalog record preserved).'
    });
  } catch (err) {
    console.error('DELETE /api/ai-paper-generator/textbooks/[id] error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to remove digital textbook.' },
      { status: 500 }
    );
  }
}
