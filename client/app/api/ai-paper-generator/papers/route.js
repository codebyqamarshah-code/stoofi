import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import {
  DigitalTextbook,
  TextbookChapter,
  AIPaper,
  AIPaperAnswerKey,
  AIPaperHistory
} from '@/lib/models';
import {
  authorizeAiPaperRequest,
  getModuleSettings,
  getTeacherAcademicScope,
  isSubjectOrClassAllowedForTeacher
} from '@/lib/aiPaperAuth';
import {
  generateFullExamPaper,
  validateMarksDistribution
} from '@/lib/geminiPaperGenerator';

export const dynamic = 'force-dynamic';

const escapeRegex = (val = '') => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function GET(req) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const search = String(searchParams.get('search') || '').trim();
    const status = String(searchParams.get('status') || '').trim();
    const subject = String(searchParams.get('subject') || '').trim();
    const className = String(searchParams.get('className') || '').trim();
    const difficulty = String(searchParams.get('difficulty') || '').trim();

    const query = {};
    if (user.role === 'Teacher') {
      query.createdBy = user._id;
    }
    if (status && status !== 'All') {
      query.status = status;
    }
    if (subject && subject !== 'All') {
      query.subject = { $regex: `^${escapeRegex(subject)}$`, $options: 'i' };
    }
    if (className && className !== 'All') {
      query.className = { $regex: escapeRegex(className), $options: 'i' };
    }
    if (difficulty && difficulty !== 'All') {
      query.difficulty = difficulty;
    }
    if (search) {
      const esc = escapeRegex(search);
      query.$or = [
        { paperTitle: { $regex: esc, $options: 'i' } },
        { subject: { $regex: esc, $options: 'i' } },
        { className: { $regex: esc, $options: 'i' } },
        { textbookTitle: { $regex: esc, $options: 'i' } },
        { createdByName: { $regex: esc, $options: 'i' } }
      ];
    }

    const papers = await AIPaper.find(query)
      .sort({ updatedAt: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      data: papers
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/papers error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to fetch saved papers.' },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  const startTime = Date.now();
  let body = {};

  try {
    await connectDB();
    body = await req.json();

    const {
      paperTitle,
      academicSession = '',
      className,
      section = '',
      subject,
      examType = 'Mid-Term Examination',
      examDate = '',
      duration = '90 Minutes',
      totalMarks,
      difficulty = 'Medium',
      language = 'English',
      customInstructions = '',
      generalInstructions,
      textbookId,
      selectedChapterIds = [],
      distribution = []
    } = body || {};

    if (!String(paperTitle || '').trim()) {
      return NextResponse.json({ success: false, message: 'Paper Title is required.' }, { status: 400 });
    }
    if (!String(className || '').trim()) {
      return NextResponse.json({ success: false, message: 'Class / Program is required.' }, { status: 400 });
    }
    if (!String(subject || '').trim()) {
      return NextResponse.json({ success: false, message: 'Subject is required.' }, { status: 400 });
    }
    if (!textbookId || !mongoose.Types.ObjectId.isValid(String(textbookId))) {
      return NextResponse.json(
        { success: false, message: 'Please select a valid digital textbook.' },
        { status: 400 }
      );
    }
    if (!Array.isArray(selectedChapterIds) || selectedChapterIds.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Please select at least one chapter for paper generation.' },
        { status: 400 }
      );
    }

    const distValidation = validateMarksDistribution(distribution, totalMarks);
    if (!distValidation.valid) {
      return NextResponse.json(
        { success: false, message: distValidation.error },
        { status: 400 }
      );
    }

    const settings = await getModuleSettings();

    if (user.role === 'Teacher' && settings.enforceTeacherSubjectAssignment) {
      const scope = await getTeacherAcademicScope(user);
      if (!isSubjectOrClassAllowedForTeacher(scope, { className, subject }, true)) {
        return NextResponse.json(
          {
            success: false,
            message: `Access denied. You are not assigned to generate papers for ${subject} (${className}).`
          },
          { status: 403 }
        );
      }
    }

    const textbook = await DigitalTextbook.findById(textbookId).lean();
    if (!textbook) {
      return NextResponse.json(
        { success: false, message: 'Selected digital textbook was not found.' },
        { status: 404 }
      );
    }
    if (textbook.processingStatus !== 'Completed') {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot generate paper: textbook "${textbook.title}" processing status is "${textbook.processingStatus}".`
        },
        { status: 400 }
      );
    }

    const validChapterIds = selectedChapterIds.filter((cid) =>
      mongoose.Types.ObjectId.isValid(String(cid))
    );
    const chapters = await TextbookChapter.find({
      _id: { $in: validChapterIds },
      textbookId: textbook._id
    })
      .sort({ chapterNumber: 1, startPage: 1 })
      .lean();

    if (chapters.length === 0) {
      return NextResponse.json(
        { success: false, message: 'None of the selected chapters belong to the chosen textbook.' },
        { status: 400 }
      );
    }

    const generated = await generateFullExamPaper({
      paperTitle: String(paperTitle).trim(),
      subject: String(subject).trim(),
      className: String(className).trim(),
      examType: String(examType || 'Examination').trim(),
      totalMarks: distValidation.calculatedTotal,
      difficulty,
      language,
      customInstructions: String(customInstructions || '').trim(),
      distribution: distValidation.normalized,
      chapters,
      maxChapterChars: Number(settings.maxChapterCharsForAi) || 48000,
      modelOverride: settings.defaultModel
    });

    const actorName =
      user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username || user.role;

    const resolvedInstructions =
      Array.isArray(generalInstructions) && generalInstructions.length > 0
        ? generalInstructions.map((s) => String(s || '').trim()).filter(Boolean)
        : settings.defaultInstructions || [];

    const selectedChaptersMeta = chapters.map((ch) => ({
      chapterId: ch._id,
      chapterNumber: ch.chapterNumber,
      title: ch.title,
      startPage: ch.startPage,
      endPage: ch.endPage
    }));

    // Save as Draft so Teacher MUST review & approve in Paper Editor before finalization
    const paperDoc = await AIPaper.create({
      paperTitle: String(paperTitle).trim(),
      academicSession: String(academicSession || '').trim(),
      className: String(className).trim(),
      section: String(section || '').trim(),
      subject: String(subject).trim(),
      examType: String(examType || 'Mid-Term Examination').trim(),
      examDate: String(examDate || '').trim(),
      duration: String(duration || settings.defaultDuration || '90 Minutes').trim(),
      totalMarks: generated.totalMarks,
      difficulty,
      language,
      customInstructions: String(customInstructions || '').trim(),
      generalInstructions: resolvedInstructions,
      textbookId: textbook._id,
      textbookTitle: textbook.title,
      selectedChapters: selectedChaptersMeta,
      distribution: generated.normalizedDistribution,
      sections: generated.sections,
      status: 'Draft',
      aiProvider: 'gemini',
      aiModel: generated.modelUsed,
      warnings: generated.warnings,
      createdBy: user._id,
      createdByName: actorName,
      createdByRole: user.role
    });

    const answerKeyDoc = await AIPaperAnswerKey.create({
      paperId: paperDoc._id,
      paperTitle: paperDoc.paperTitle,
      subject: paperDoc.subject,
      className: paperDoc.className,
      totalMarks: paperDoc.totalMarks,
      entries: generated.answerKeyEntries,
      createdBy: user._id,
      updatedBy: user._id
    });

    await AIPaperHistory.create({
      paperId: paperDoc._id,
      textbookId: textbook._id,
      action: 'GENERATED',
      paperTitle: paperDoc.paperTitle,
      subject: paperDoc.subject,
      className: paperDoc.className,
      academicSession: paperDoc.academicSession,
      selectedChapterTitles: chapters.map((c) => `Ch ${c.chapterNumber}: ${c.title}`),
      totalMarks: paperDoc.totalMarks,
      difficulty: paperDoc.difficulty,
      language: paperDoc.language,
      aiProvider: 'gemini',
      aiModel: generated.modelUsed,
      questionsGenerated: generated.questionsCount,
      durationMs: Date.now() - startTime,
      configSnapshot: {
        paperTitle: paperDoc.paperTitle,
        academicSession: paperDoc.academicSession,
        className: paperDoc.className,
        section: paperDoc.section,
        subject: paperDoc.subject,
        examType: paperDoc.examType,
        duration: paperDoc.duration,
        totalMarks: paperDoc.totalMarks,
        difficulty: paperDoc.difficulty,
        language: paperDoc.language,
        customInstructions: paperDoc.customInstructions,
        textbookId: String(textbook._id),
        selectedChapterIds: chapters.map((c) => String(c._id)),
        distribution: generated.normalizedDistribution
      },
      notes: `Generated ${generated.questionsCount} questions (${paperDoc.totalMarks} marks) from ${chapters.length} chapter(s).`,
      performedBy: user._id,
      performedByName: actorName,
      performedByRole: user.role
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Examination paper generated as Draft. Review, edit, and approve in the Paper Editor.',
        data: {
          paper: paperDoc,
          answerKey: answerKeyDoc
        }
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/ai-paper-generator/papers error:', err);

    const actorName =
      user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username || user.role;
    await AIPaperHistory.create({
      action: 'GENERATION_FAILED',
      paperTitle: String(body?.paperTitle || 'Untitled Paper'),
      subject: String(body?.subject || ''),
      className: String(body?.className || ''),
      totalMarks: Number(body?.totalMarks) || 0,
      difficulty: String(body?.difficulty || ''),
      language: String(body?.language || 'English'),
      durationMs: Date.now() - startTime,
      notes: err.message || 'Generation failed',
      performedBy: user._id,
      performedByName: actorName,
      performedByRole: user.role
    }).catch(() => null);

    const status = err.isConfigError
      ? 503
      : Number.isInteger(err.statusCode) && err.statusCode >= 400
        ? err.statusCode
        : 400;
    return NextResponse.json(
      {
        success: false,
        isConfigError: Boolean(err.isConfigError),
        message: err.message || 'Failed to generate examination paper.'
      },
      { status }
    );
  }
}
