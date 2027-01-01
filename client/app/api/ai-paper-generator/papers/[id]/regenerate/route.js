import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import {
  TextbookChapter,
  AIPaper,
  AIPaperAnswerKey,
  AIPaperHistory
} from '@/lib/models';
import {
  authorizeAiPaperRequest,
  canAccessPaperRecord,
  getModuleSettings
} from '@/lib/aiPaperAuth';
import {
  regenerateSectionOrQuestion,
  generateFullExamPaper
} from '@/lib/geminiPaperGenerator';

export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  const startTime = Date.now();

  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid paper ID.' }, { status: 400 });
    }

    const paper = await AIPaper.findById(id);
    if (!paper) {
      return NextResponse.json({ success: false, message: 'Paper not found.' }, { status: 404 });
    }

    if (!canAccessPaperRecord(user, paper)) {
      return NextResponse.json(
        { success: false, message: 'Access denied for this paper.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const scope = String(body?.scope || 'question').trim(); // 'question' | 'section' | 'duplicate' | 'full'
    const actorName =
      user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username || user.role;

    // 1. Duplicate existing paper + answer key as a fresh editable Draft
    if (scope === 'duplicate') {
      const origKey = await AIPaperAnswerKey.findOne({ paperId: paper._id }).lean();
      const plain = paper.toObject();
      delete plain._id;
      delete plain.createdAt;
      delete plain.updatedAt;

      const duplicated = await AIPaper.create({
        ...plain,
        paperTitle: String(body.newTitle || `${paper.paperTitle} (Copy)`).trim(),
        status: 'Draft',
        approvedAt: null,
        approvedBy: null,
        finalizedAt: null,
        duplicatedFrom: paper._id,
        createdBy: user._id,
        createdByName: actorName,
        createdByRole: user.role
      });

      const duplicatedKey = await AIPaperAnswerKey.create({
        paperId: duplicated._id,
        paperTitle: duplicated.paperTitle,
        subject: duplicated.subject,
        className: duplicated.className,
        totalMarks: duplicated.totalMarks,
        entries: origKey?.entries || [],
        createdBy: user._id,
        updatedBy: user._id
      });

      await AIPaperHistory.create({
        paperId: duplicated._id,
        textbookId: duplicated.textbookId,
        action: 'DUPLICATED',
        paperTitle: duplicated.paperTitle,
        subject: duplicated.subject,
        className: duplicated.className,
        academicSession: duplicated.academicSession,
        selectedChapterTitles: (duplicated.selectedChapters || []).map(
          (c) => `Ch ${c.chapterNumber}: ${c.title}`
        ),
        totalMarks: duplicated.totalMarks,
        difficulty: duplicated.difficulty,
        language: duplicated.language,
        aiProvider: duplicated.aiProvider,
        aiModel: duplicated.aiModel,
        notes: `Duplicated from "${paper.paperTitle}".`,
        performedBy: user._id,
        performedByName: actorName,
        performedByRole: user.role
      }).catch(() => null);

      return NextResponse.json(
        {
          success: true,
          message: 'Paper duplicated as a new editable Draft.',
          data: { paper: duplicated, answerKey: duplicatedKey }
        },
        { status: 201 }
      );
    }

    // Load selected textbook chapters for AI regeneration
    const settings = await getModuleSettings();
    const chapterIds = (paper.selectedChapters || [])
      .map((c) => c.chapterId)
      .filter((cid) => cid && mongoose.Types.ObjectId.isValid(String(cid)));

    let chapters = [];
    if (chapterIds.length > 0) {
      chapters = await TextbookChapter.find({ _id: { $in: chapterIds } })
        .sort({ chapterNumber: 1 })
        .lean();
    }
    if (chapters.length === 0 && paper.textbookId) {
      chapters = await TextbookChapter.find({ textbookId: paper.textbookId })
        .sort({ chapterNumber: 1 })
        .lean();
    }
    if (chapters.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Original textbook chapters are no longer available for regeneration.' },
        { status: 400 }
      );
    }

    // 2. Regenerate a brand-new paper using this paper's saved configuration
    if (scope === 'full') {
      const dist =
        Array.isArray(paper.distribution) && paper.distribution.length > 0
          ? paper.distribution
          : paper.sections.map((sec) => ({
              questionType: sec.questionType,
              label: sec.title,
              count: sec.questions.length,
              marksPerQuestion: sec.marksPerQuestion || sec.questions[0]?.marks || 1,
              sectionTitle: sec.title
            }));

      const generated = await generateFullExamPaper({
        paperTitle: String(body.newTitle || `${paper.paperTitle} (Regenerated)`).trim(),
        subject: paper.subject,
        className: paper.className,
        examType: paper.examType,
        totalMarks: paper.totalMarks,
        difficulty: body.difficulty || paper.difficulty,
        language: body.language || paper.language,
        customInstructions: body.customInstructions ?? paper.customInstructions,
        distribution: dist,
        chapters,
        maxChapterChars: Number(settings.maxChapterCharsForAi) || 48000,
        modelOverride: settings.defaultModel
      });

      const freshPaper = await AIPaper.create({
        paperTitle: String(body.newTitle || `${paper.paperTitle} (Regenerated)`).trim(),
        academicSession: paper.academicSession,
        className: paper.className,
        section: paper.section,
        subject: paper.subject,
        examType: paper.examType,
        examDate: paper.examDate,
        duration: paper.duration,
        totalMarks: generated.totalMarks,
        difficulty: body.difficulty || paper.difficulty,
        language: body.language || paper.language,
        customInstructions: body.customInstructions ?? paper.customInstructions,
        generalInstructions: paper.generalInstructions,
        textbookId: paper.textbookId,
        textbookTitle: paper.textbookTitle,
        selectedChapters: paper.selectedChapters,
        distribution: generated.normalizedDistribution,
        sections: generated.sections,
        status: 'Draft',
        aiProvider: 'gemini',
        aiModel: generated.modelUsed,
        warnings: generated.warnings,
        duplicatedFrom: paper._id,
        createdBy: user._id,
        createdByName: actorName,
        createdByRole: user.role
      });

      const freshKey = await AIPaperAnswerKey.create({
        paperId: freshPaper._id,
        paperTitle: freshPaper.paperTitle,
        subject: freshPaper.subject,
        className: freshPaper.className,
        totalMarks: freshPaper.totalMarks,
        entries: generated.answerKeyEntries,
        createdBy: user._id,
        updatedBy: user._id
      });

      await AIPaperHistory.create({
        paperId: freshPaper._id,
        textbookId: freshPaper.textbookId,
        action: 'REGENERATED_PAPER',
        paperTitle: freshPaper.paperTitle,
        subject: freshPaper.subject,
        className: freshPaper.className,
        academicSession: freshPaper.academicSession,
        selectedChapterTitles: chapters.map((c) => `Ch ${c.chapterNumber}: ${c.title}`),
        totalMarks: freshPaper.totalMarks,
        difficulty: freshPaper.difficulty,
        language: freshPaper.language,
        aiProvider: 'gemini',
        aiModel: generated.modelUsed,
        questionsGenerated: generated.questionsCount,
        durationMs: Date.now() - startTime,
        notes: `Regenerated fresh paper from configuration of "${paper.paperTitle}".`,
        performedBy: user._id,
        performedByName: actorName,
        performedByRole: user.role
      }).catch(() => null);

      return NextResponse.json(
        {
          success: true,
          message: 'Generated a fresh paper using the previous configuration.',
          data: { paper: freshPaper, answerKey: freshKey }
        },
        { status: 201 }
      );
    }

    // 3. Regenerate single question OR entire section in place inside the Paper Editor
    const sectionIndex = paper.sections.findIndex((s) => s.sectionId === body.sectionId);
    if (sectionIndex === -1) {
      return NextResponse.json({ success: false, message: 'Target section not found in paper.' }, { status: 404 });
    }
    const targetSection = paper.sections[sectionIndex];

    let targetQuestion = null;
    let qIndex = -1;
    if (scope === 'question') {
      qIndex = targetSection.questions.findIndex((q) => q.questionId === body.questionId);
      if (qIndex === -1) {
        return NextResponse.json({ success: false, message: 'Target question not found in section.' }, { status: 404 });
      }
      targetQuestion = targetSection.questions[qIndex];
    }

    const existingPrompts = [];
    for (const sec of paper.sections) {
      for (const q of sec.questions) {
        existingPrompts.push(q.prompt);
      }
    }

    const regenResult = await regenerateSectionOrQuestion({
      subject: paper.subject,
      className: paper.className,
      difficulty: body.difficulty || targetQuestion?.difficulty || paper.difficulty,
      language: paper.language,
      section: targetSection,
      targetQuestion: scope === 'question' ? targetQuestion : null,
      existingPrompts,
      chapters,
      customPrompt: String(body.customPrompt || '').trim(),
      maxChapterChars: Number(settings.maxChapterCharsForAi) || 48000,
      modelOverride: settings.defaultModel
    });

    let answerKeyDoc = await AIPaperAnswerKey.findOne({ paperId: paper._id });
    if (!answerKeyDoc) {
      answerKeyDoc = new AIPaperAnswerKey({
        paperId: paper._id,
        paperTitle: paper.paperTitle,
        subject: paper.subject,
        className: paper.className,
        totalMarks: paper.totalMarks,
        entries: [],
        createdBy: paper.createdBy || user._id
      });
    }

    if (scope === 'question') {
      const newQ = regenResult.questions[0];
      const newAns = regenResult.answerEntries[0];
      paper.sections[sectionIndex].questions[qIndex] = newQ;

      const ansIdx = answerKeyDoc.entries.findIndex((e) => e.questionId === newQ.questionId);
      if (ansIdx >= 0) {
        answerKeyDoc.entries[ansIdx] = newAns;
      } else {
        answerKeyDoc.entries.push(newAns);
      }
    } else {
      // Replace entire section questions while preserving global numbering & exact marks
      const oldIds = new Set(targetSection.questions.map((q) => q.questionId));
      paper.sections[sectionIndex].questions = regenResult.questions;

      let gNum = 1;
      for (const sec of paper.sections) {
        for (const q of sec.questions) {
          q.questionNumber = gNum++;
        }
      }

      const remainingEntries = (answerKeyDoc.entries || []).filter((e) => !oldIds.has(e.questionId));
      const newMap = new Map(regenResult.answerEntries.map((e) => [e.questionId, e]));
      const prevMap = new Map(remainingEntries.map((e) => [e.questionId, e]));

      const orderedEntries = [];
      for (const sec of paper.sections) {
        for (const q of sec.questions) {
          const entry = newMap.get(q.questionId) || prevMap.get(q.questionId);
          if (entry) {
            orderedEntries.push({
              ...(entry.toObject ? entry.toObject() : entry),
              questionNumber: q.questionNumber,
              sectionId: sec.sectionId,
              sectionTitle: sec.title,
              marks: q.marks
            });
          }
        }
      }
      answerKeyDoc.entries = orderedEntries;
    }

    // Re-open paper as Draft if it was previously approved/finalized so teacher re-approves regenerated questions
    paper.status = 'Draft';
    paper.aiModel = regenResult.modelUsed;
    await paper.save();

    answerKeyDoc.updatedBy = user._id;
    await answerKeyDoc.save();

    await AIPaperHistory.create({
      paperId: paper._id,
      textbookId: paper.textbookId,
      action: scope === 'question' ? 'REGENERATED_QUESTION' : 'REGENERATED_SECTION',
      paperTitle: paper.paperTitle,
      subject: paper.subject,
      className: paper.className,
      totalMarks: paper.totalMarks,
      difficulty: paper.difficulty,
      language: paper.language,
      aiProvider: 'gemini',
      aiModel: regenResult.modelUsed,
      questionsGenerated: regenResult.questions.length,
      durationMs: Date.now() - startTime,
      notes:
        scope === 'question'
          ? `Regenerated Q${targetQuestion.questionNumber} in "${targetSection.title}".`
          : `Regenerated all ${regenResult.questions.length} question(s) in "${targetSection.title}".`,
      performedBy: user._id,
      performedByName: actorName,
      performedByRole: user.role
    }).catch(() => null);

    return NextResponse.json({
      success: true,
      message:
        scope === 'question'
          ? `Question #${targetQuestion.questionNumber} regenerated successfully.`
          : `Section "${targetSection.title}" regenerated successfully.`,
      data: {
        paper,
        answerKey: answerKeyDoc
      }
    });
  } catch (err) {
    console.error('POST /api/ai-paper-generator/papers/[id]/regenerate error:', err);
    const status = err.isConfigError
      ? 503
      : Number.isInteger(err.statusCode) && err.statusCode >= 400
        ? err.statusCode
        : 400;
    return NextResponse.json(
      {
        success: false,
        isConfigError: Boolean(err.isConfigError),
        message: err.message || 'Regeneration failed.'
      },
      { status }
    );
  }
}
