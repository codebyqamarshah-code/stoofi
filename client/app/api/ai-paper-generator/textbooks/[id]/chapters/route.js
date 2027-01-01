import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { DigitalTextbook, TextbookChapter } from '@/lib/models';
import {
  authorizeAiPaperRequest,
  canModifyTextbookRecord
} from '@/lib/aiPaperAuth';
import { retrieveTextbookPdf } from '@/lib/storageAdapter';
import {
  extractPagesFromPdfBuffer,
  detectChaptersFromPages,
  buildChaptersFromPageBoundaries,
  buildChapterChunks,
  extractKeyTopicsFromText,
  runExtensiblePdfOcr
} from '@/lib/pdfChapterExtractor';

export const dynamic = 'force-dynamic';

const escapeRegex = (val = '') => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function GET(req, { params }) {
  const { error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid textbook ID.' }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const chapterId = searchParams.get('chapterId');
    const q = String(searchParams.get('q') || '').trim();

    if (chapterId) {
      if (!mongoose.Types.ObjectId.isValid(chapterId)) {
        return NextResponse.json({ success: false, message: 'Invalid chapter ID.' }, { status: 400 });
      }
      const chapter = await TextbookChapter.findOne({ _id: chapterId, textbookId: id }).lean();
      if (!chapter) {
        return NextResponse.json({ success: false, message: 'Chapter not found.' }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: chapter });
    }

    const filter = { textbookId: id };
    if (q) {
      const esc = escapeRegex(q);
      filter.$or = [
        { title: { $regex: esc, $options: 'i' } },
        { fullText: { $regex: esc, $options: 'i' } },
        { keyTopics: { $regex: esc, $options: 'i' } }
      ];
    }

    const chapters = await TextbookChapter.find(filter)
      .select('-fullText -chunks')
      .sort({ chapterNumber: 1, startPage: 1 })
      .lean();

    return NextResponse.json({
      success: true,
      data: chapters
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/textbooks/[id]/chapters error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to load textbook chapters.' },
      { status: 500 }
    );
  }
}

/**
 * PUT: Manual editing of chapter titles, boundaries (startPage / endPage), or direct chapter text correction.
 */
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
        { success: false, message: 'Access denied. Only the uploader or an Admin can edit chapter structure.' },
        { status: 403 }
      );
    }

    const body = await req.json();

    // Option A: Update a single chapter's title and/or fullText directly
    if (body.chapterId && !Array.isArray(body.chapters)) {
      const ch = await TextbookChapter.findOne({ _id: body.chapterId, textbookId: id });
      if (!ch) {
        return NextResponse.json({ success: false, message: 'Chapter not found.' }, { status: 404 });
      }
      if (body.title !== undefined) ch.title = String(body.title).trim() || ch.title;
      if (body.chapterNumber !== undefined) ch.chapterNumber = Math.max(1, parseInt(body.chapterNumber, 10) || ch.chapterNumber);
      ch.chapterLabel = `Chapter ${ch.chapterNumber}`;

      if (typeof body.fullText === 'string') {
        const cleanedText = body.fullText.trim();
        ch.fullText = cleanedText;
        ch.characterCount = cleanedText.length;
        ch.wordCount = cleanedText ? cleanedText.split(/\s+/).length : 0;
        ch.summary = cleanedText.replace(/\s+/g, ' ').slice(0, 260);
        ch.keyTopics = extractKeyTopicsFromText(cleanedText, 8);
        ch.chunks = buildChapterChunks(
          [{ pageNumber: ch.startPage || 1, text: cleanedText }],
          3500
        );
      }

      ch.isManuallyEdited = true;
      await ch.save();

      return NextResponse.json({
        success: true,
        message: 'Chapter updated successfully.',
        data: ch
      });
    }

    // Option B: Bulk update chapter titles & page boundaries and re-slice PDF pages accurately
    if (!Array.isArray(body.chapters) || body.chapters.length === 0) {
      return NextResponse.json(
        { success: false, message: 'At least one chapter definition is required.' },
        { status: 400 }
      );
    }

    for (let i = 0; i < body.chapters.length; i++) {
      const item = body.chapters[i];
      if (!String(item?.title || '').trim()) {
        return NextResponse.json(
          { success: false, message: `Chapter #${i + 1} title cannot be empty.` },
          { status: 400 }
        );
      }
      const sp = parseInt(item.startPage, 10);
      const ep = parseInt(item.endPage, 10);
      if (!sp || !ep || sp < 1 || ep < sp) {
        return NextResponse.json(
          {
            success: false,
            message: `Invalid page range (${item.startPage}–${item.endPage}) for "${item.title}". Start page must be >= 1 and <= end page.`
          },
          { status: 400 }
        );
      }
    }

    const pdfBuffer = await retrieveTextbookPdf(textbook);
    const extraction = await extractPagesFromPdfBuffer(pdfBuffer);

    let rebuilt = [];
    if (extraction.pages.length > 0 && !extraction.isScannedOrEmpty) {
      rebuilt = buildChaptersFromPageBoundaries(extraction.pages, body.chapters, true);
    } else {
      // Preserve existing text if PDF was manually entered or OCR'd earlier
      const existingChapters = await TextbookChapter.find({ textbookId: id }).lean();
      const existingByNum = new Map(existingChapters.map((c) => [c.chapterNumber, c]));
      rebuilt = body.chapters.map((b, idx) => {
        const num = parseInt(b.chapterNumber, 10) || idx + 1;
        const prev = existingByNum.get(num);
        const text = String(b.fullText ?? prev?.fullText ?? '').trim();
        return {
          chapterNumber: num,
          chapterLabel: `Chapter ${num}`,
          title: String(b.title).trim(),
          startPage: parseInt(b.startPage, 10) || 1,
          endPage: parseInt(b.endPage, 10) || 1,
          summary: text.replace(/\s+/g, ' ').slice(0, 260),
          keyTopics: extractKeyTopicsFromText(text, 8),
          characterCount: text.length,
          wordCount: text ? text.split(/\s+/).length : 0,
          isManuallyEdited: true,
          chunks: text ? buildChapterChunks([{ pageNumber: parseInt(b.startPage, 10) || 1, text }], 3500) : [],
          fullText: text
        };
      });
    }

    await TextbookChapter.deleteMany({ textbookId: id });
    const inserted = await TextbookChapter.insertMany(
      rebuilt.map((ch) => ({
        ...ch,
        textbookId: textbook._id,
        bookId: textbook.bookId
      }))
    );

    const totalChars = inserted.reduce((s, c) => s + (c.characterCount || 0), 0);
    textbook.chaptersCount = inserted.length;
    textbook.totalCharacters = totalChars;
    if (totalChars > 40) {
      textbook.processingStatus = 'Completed';
      textbook.processingError = '';
      textbook.processedAt = new Date();
    }
    await textbook.save();

    return NextResponse.json({
      success: true,
      message: `Saved ${inserted.length} chapter(s) and updated page boundaries.`,
      data: inserted.map((c) => ({
        _id: c._id,
        chapterNumber: c.chapterNumber,
        chapterLabel: c.chapterLabel,
        title: c.title,
        startPage: c.startPage,
        endPage: c.endPage,
        summary: c.summary,
        keyTopics: c.keyTopics,
        characterCount: c.characterCount,
        wordCount: c.wordCount,
        isManuallyEdited: c.isManuallyEdited
      }))
    });
  } catch (err) {
    console.error('PUT /api/ai-paper-generator/textbooks/[id]/chapters error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to save manual chapter boundaries.' },
      { status: 500 }
    );
  }
}

/**
 * POST: Re-run automatic PDF text extraction or trigger extensible AI Vision OCR for scanned PDFs.
 */
export async function POST(req, { params }) {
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
        { success: false, message: 'Access denied. Only the uploader or an Admin can reprocess this textbook.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = body?.action === 'ocr' ? 'ocr' : 'reprocess';

    textbook.processingStatus = 'Processing';
    if (action === 'ocr') textbook.ocrStatus = 'Processing';
    await textbook.save();

    const pdfBuffer = await retrieveTextbookPdf(textbook);

    try {
      let pages = [];
      let totalPages = 0;
      let totalCharacters = 0;

      if (action === 'ocr') {
        pages = await runExtensiblePdfOcr({ buffer: pdfBuffer });
        totalPages = pages.length;
        totalCharacters = pages.reduce((s, p) => s + (p.text?.length || 0), 0);
        textbook.extractionMethod = 'gemini-ocr';
        textbook.ocrRequired = false;
        textbook.ocrStatus = 'Completed';
      } else {
        const extraction = await extractPagesFromPdfBuffer(pdfBuffer);
        if (extraction.isScannedOrEmpty) {
          textbook.processingStatus = 'Failed';
          textbook.ocrRequired = true;
          textbook.ocrStatus = 'Pending';
          textbook.totalPages = extraction.totalPages;
          textbook.totalCharacters = extraction.totalCharacters;
          textbook.processingError =
            'Scanned or image-based PDF detected: no machine-readable text layer found. Click "Run AI Vision OCR" or upload a searchable PDF.';
          await textbook.save();
          return NextResponse.json(
            {
              success: false,
              ocrRequired: true,
              message: textbook.processingError,
              data: { textbook, chapters: [] }
            },
            { status: 422 }
          );
        }
        pages = extraction.pages;
        totalPages = extraction.totalPages;
        totalCharacters = extraction.totalCharacters;
        textbook.extractionMethod = 'pdf-text-layer';
        textbook.ocrRequired = false;
        textbook.ocrStatus = 'NotNeeded';
      }

      const detected = detectChaptersFromPages(pages);
      await TextbookChapter.deleteMany({ textbookId: textbook._id });
      const created = detected.length
        ? await TextbookChapter.insertMany(
            detected.map((ch) => ({
              ...ch,
              textbookId: textbook._id,
              bookId: textbook.bookId
            }))
          )
        : [];

      textbook.processingStatus = 'Completed';
      textbook.processingError = '';
      textbook.totalPages = totalPages;
      textbook.totalCharacters = totalCharacters;
      textbook.chaptersCount = created.length;
      textbook.processedAt = new Date();
      await textbook.save();

      return NextResponse.json({
        success: true,
        message: `${action === 'ocr' ? 'AI Vision OCR' : 'PDF extraction'} completed: ${created.length} chapter(s) ready.`,
        data: {
          textbook,
          chapters: created.map((c) => ({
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
          }))
        }
      });
    } catch (procErr) {
      textbook.processingStatus = 'Failed';
      if (action === 'ocr') textbook.ocrStatus = 'Failed';
      textbook.processingError = procErr.message || 'Processing failed.';
      await textbook.save();
      return NextResponse.json(
        { success: false, message: textbook.processingError },
        { status: 422 }
      );
    }
  } catch (err) {
    console.error('POST /api/ai-paper-generator/textbooks/[id]/chapters error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to process textbook chapters.' },
      { status: 500 }
    );
  }
}
