import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { connectDB } from '@/lib/db';
import {
  AIPaper,
  AIPaperAnswerKey,
  AIPaperHistory
} from '@/lib/models';
import {
  authorizeAiPaperRequest,
  canAccessPaperRecord,
  getModuleSettings
} from '@/lib/aiPaperAuth';

export const dynamic = 'force-dynamic';

function sanitizeAndRecalculateSections(rawSections = []) {
  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    throw new Error('A paper must contain at least one section with questions.');
  }

  let globalNum = 1;
  let grandTotal = 0;

  const sections = rawSections.map((sec, sIdx) => {
    const sectionId = String(sec.sectionId || `sec_${sIdx + 1}_${crypto.randomBytes(2).toString('hex')}`);
    const title = String(sec.title || `Section ${String.fromCharCode(65 + sIdx)}`).trim();
    const qType = String(sec.questionType || 'SHORT').trim().toUpperCase();
    const rawQuestions = Array.isArray(sec.questions) ? sec.questions : [];

    if (rawQuestions.length === 0) {
      throw new Error(`Section "${title}" cannot be empty. Add a question or remove the empty section.`);
    }

    let sectionMarks = 0;
    const questions = rawQuestions.map((q) => {
      const prompt = String(q.prompt || '').trim();
      if (!prompt) {
        throw new Error(`Question #${globalNum} in "${title}" has empty question text.`);
      }
      const marks = Number(q.marks);
      if (!Number.isFinite(marks) || marks < 0.5 || marks > 100) {
        throw new Error(`Invalid marks (${q.marks}) on question #${globalNum} in "${title}".`);
      }

      const questionId = String(q.questionId || `q_${globalNum}_${crypto.randomBytes(3).toString('hex')}`);
      const itemType = String(q.questionType || qType).trim().toUpperCase();

      let options = [];
      if (itemType === 'MCQ') {
        const labels = ['A', 'B', 'C', 'D'];
        const rawOpts = Array.isArray(q.options) ? q.options : [];
        options = labels.map((lbl, idx) => ({
          label: lbl,
          text: String(rawOpts[idx]?.text || `Option ${lbl}`).trim() || `Option ${lbl}`
        }));
      }

      sectionMarks += marks;
      const built = {
        questionId,
        questionNumber: globalNum,
        questionType: itemType,
        prompt,
        marks: Math.round(marks * 100) / 100,
        difficulty: ['Easy', 'Medium', 'Hard'].includes(q.difficulty) ? q.difficulty : 'Medium',
        options,
        answerLines: Math.max(0, parseInt(q.answerLines, 10) || (itemType === 'MCQ' ? 0 : 4)),
        sourceChapterNumber: q.sourceChapterNumber ? Number(q.sourceChapterNumber) : null,
        sourceChapterTitle: String(q.sourceChapterTitle || ''),
        sourcePage: q.sourcePage ? Number(q.sourcePage) : null
      };
      globalNum++;
      return built;
    });

    const roundedSection = Math.round(sectionMarks * 100) / 100;
    grandTotal += roundedSection;

    return {
      sectionId,
      title,
      instruction: String(sec.instruction || '').trim(),
      questionType: qType,
      marksPerQuestion: questions[0]?.marks || 1,
      totalSectionMarks: roundedSection,
      order: sIdx + 1,
      questions
    };
  });

  return {
    sections,
    calculatedTotalMarks: Math.round(grandTotal * 100) / 100,
    totalQuestions: globalNum - 1
  };
}

export async function GET(req, { params }) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid paper ID.' }, { status: 400 });
    }

    const paper = await AIPaper.findById(id).lean();
    if (!paper) {
      return NextResponse.json({ success: false, message: 'Saved paper not found.' }, { status: 404 });
    }

    if (!canAccessPaperRecord(user, paper)) {
      return NextResponse.json(
        { success: false, message: 'Access denied. You are not authorized to view this paper.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const includeAnswerKey = searchParams.get('includeAnswerKey') === 'true';

    let answerKey = null;
    if (includeAnswerKey) {
      answerKey = await AIPaperAnswerKey.findOne({ paperId: paper._id }).lean();
    }

    return NextResponse.json({
      success: true,
      data: {
        paper,
        ...(includeAnswerKey ? { answerKey } : {})
      }
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/papers/[id] error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to load paper.' },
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
      return NextResponse.json({ success: false, message: 'Invalid paper ID.' }, { status: 400 });
    }

    const paper = await AIPaper.findById(id);
    if (!paper) {
      return NextResponse.json({ success: false, message: 'Paper not found.' }, { status: 404 });
    }

    if (!canAccessPaperRecord(user, paper)) {
      return NextResponse.json(
        { success: false, message: 'Access denied. You cannot modify another user’s paper.' },
        { status: 403 }
      );
    }

    const body = await req.json();

    if (body.paperTitle !== undefined) {
      const t = String(body.paperTitle).trim();
      if (!t) return NextResponse.json({ success: false, message: 'Paper Title cannot be empty.' }, { status: 400 });
      paper.paperTitle = t;
    }
    if (body.academicSession !== undefined) paper.academicSession = String(body.academicSession || '').trim();
    if (body.className !== undefined) paper.className = String(body.className || '').trim() || paper.className;
    if (body.section !== undefined) paper.section = String(body.section || '').trim();
    if (body.subject !== undefined) paper.subject = String(body.subject || '').trim() || paper.subject;
    if (body.examType !== undefined) paper.examType = String(body.examType || '').trim();
    if (body.examDate !== undefined) paper.examDate = String(body.examDate || '').trim();
    if (body.duration !== undefined) paper.duration = String(body.duration || '').trim();
    if (body.difficulty && ['Easy', 'Medium', 'Hard', 'Mixed'].includes(body.difficulty)) {
      paper.difficulty = body.difficulty;
    }
    if (body.language && ['English', 'Urdu'].includes(body.language)) {
      paper.language = body.language;
    }
    if (body.customInstructions !== undefined) {
      paper.customInstructions = String(body.customInstructions || '').trim();
    }
    if (Array.isArray(body.generalInstructions)) {
      paper.generalInstructions = body.generalInstructions
        .map((s) => String(s || '').trim())
        .filter(Boolean);
    }

    let totalQuestionsCount = 0;
    if (Array.isArray(body.sections)) {
      const { sections, calculatedTotalMarks, totalQuestions } = sanitizeAndRecalculateSections(body.sections);
      paper.sections = sections;
      paper.totalMarks = calculatedTotalMarks;
      totalQuestionsCount = totalQuestions;

      // Keep distribution metadata synchronized with edited sections
      paper.distribution = sections.map((sec) => ({
        questionType: sec.questionType,
        label: sec.title,
        count: sec.questions.length,
        marksPerQuestion: sec.marksPerQuestion,
        sectionTitle: sec.title,
        customPrompt: ''
      }));
    } else {
      totalQuestionsCount = (paper.sections || []).reduce(
        (sum, sec) => sum + (sec.questions?.length || 0),
        0
      );
    }

    // Status transitions: Draft -> Approved -> Finalized
    let historyAction = 'EDITED';
    if (body.status && ['Draft', 'Approved', 'Finalized', 'Archived'].includes(body.status)) {
      if (body.status === 'Finalized' && paper.status === 'Draft' && !body.approveAndFinalize) {
        return NextResponse.json(
          {
            success: false,
            message: 'Please approve the paper in the Paper Editor before finalizing it.'
          },
          { status: 400 }
        );
      }

      if (body.status === 'Approved' || body.approveAndFinalize) {
        paper.approvedAt = new Date();
        paper.approvedBy = user._id;
        historyAction = 'APPROVED';
      }
      if (body.status === 'Finalized') {
        paper.finalizedAt = new Date();
        historyAction = 'FINALIZED';
      }
      paper.status = body.status;
    }

    await paper.save();

    // Synchronize Separate Answer Key cleanly with edited questions
    let answerKeyDoc = await AIPaperAnswerKey.findOne({ paperId: paper._id });
    const incomingEntries = Array.isArray(body.answerKeyEntries) ? body.answerKeyEntries : null;
    const prevByQuestionId = new Map(
      (incomingEntries || answerKeyDoc?.entries || []).map((e) => [String(e.questionId), e])
    );

    const syncedEntries = [];
    for (const sec of paper.sections) {
      for (const q of sec.questions) {
        const prev = prevByQuestionId.get(String(q.questionId)) || {};
        let correctOpt = String(prev.correctOption || '').trim();
        if (q.questionType === 'MCQ' && !['A', 'B', 'C', 'D'].includes(correctOpt.toUpperCase())) {
          correctOpt = 'A';
        } else if (q.questionType === 'MCQ') {
          correctOpt = correctOpt.toUpperCase();
        }

        syncedEntries.push({
          questionId: q.questionId,
          sectionId: sec.sectionId,
          sectionTitle: sec.title,
          questionNumber: q.questionNumber,
          questionType: q.questionType,
          marks: q.marks,
          correctOption: correctOpt,
          answerText: String(prev.answerText || (correctOpt ? `Correct Answer: ${correctOpt}` : '')).trim(),
          markingGuidance: String(
            prev.markingGuidance || `Award ${q.marks} mark(s) for accurate response.`
          ).trim(),
          sourceChapterTitle: q.sourceChapterTitle || prev.sourceChapterTitle || '',
          sourcePage: q.sourcePage ?? prev.sourcePage ?? null
        });
      }
    }

    if (answerKeyDoc) {
      answerKeyDoc.paperTitle = paper.paperTitle;
      answerKeyDoc.subject = paper.subject;
      answerKeyDoc.className = paper.className;
      answerKeyDoc.totalMarks = paper.totalMarks;
      answerKeyDoc.entries = syncedEntries;
      answerKeyDoc.updatedBy = user._id;
      await answerKeyDoc.save();
    } else {
      answerKeyDoc = await AIPaperAnswerKey.create({
        paperId: paper._id,
        paperTitle: paper.paperTitle,
        subject: paper.subject,
        className: paper.className,
        totalMarks: paper.totalMarks,
        entries: syncedEntries,
        createdBy: paper.createdBy || user._id,
        updatedBy: user._id
      });
    }

    const actorName =
      user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username || user.role;

    await AIPaperHistory.create({
      paperId: paper._id,
      textbookId: paper.textbookId,
      action: historyAction,
      paperTitle: paper.paperTitle,
      subject: paper.subject,
      className: paper.className,
      academicSession: paper.academicSession,
      selectedChapterTitles: (paper.selectedChapters || []).map(
        (c) => `Ch ${c.chapterNumber}: ${c.title}`
      ),
      totalMarks: paper.totalMarks,
      difficulty: paper.difficulty,
      language: paper.language,
      aiProvider: paper.aiProvider,
      aiModel: paper.aiModel,
      questionsGenerated: totalQuestionsCount,
      notes:
        historyAction === 'APPROVED'
          ? 'Paper reviewed and approved by teacher.'
          : historyAction === 'FINALIZED'
            ? 'Paper finalized for official examination printing.'
            : 'Saved edits in Paper Editor.',
      performedBy: user._id,
      performedByName: actorName,
      performedByRole: user.role
    }).catch(() => null);

    return NextResponse.json({
      success: true,
      message:
        historyAction === 'APPROVED'
          ? 'Paper approved successfully! Ready for PDF generation and finalization.'
          : historyAction === 'FINALIZED'
            ? 'Paper finalized successfully!'
            : 'Paper draft and answer key saved successfully.',
      data: {
        paper,
        answerKey: answerKeyDoc
      }
    });
  } catch (err) {
    console.error('PUT /api/ai-paper-generator/papers/[id] error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to save paper changes.' },
      { status: 400 }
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
      return NextResponse.json({ success: false, message: 'Invalid paper ID.' }, { status: 400 });
    }

    const paper = await AIPaper.findById(id);
    if (!paper) {
      return NextResponse.json({ success: false, message: 'Paper not found.' }, { status: 404 });
    }

    if (!canAccessPaperRecord(user, paper)) {
      return NextResponse.json(
        { success: false, message: 'Access denied. You cannot delete another user’s paper.' },
        { status: 403 }
      );
    }

    if (user.role === 'Teacher') {
      const settings = await getModuleSettings();
      if (settings.allowTeacherDeleteOwnPapers === false) {
        return NextResponse.json(
          { success: false, message: 'Paper deletion by Teachers is disabled in module settings.' },
          { status: 403 }
        );
      }
    }

    await AIPaperAnswerKey.deleteOne({ paperId: paper._id });
    await AIPaper.findByIdAndDelete(paper._id);

    return NextResponse.json({
      success: true,
      message: 'Paper and associated answer key deleted successfully.'
    });
  } catch (err) {
    console.error('DELETE /api/ai-paper-generator/papers/[id] error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to delete paper.' },
      { status: 500 }
    );
  }
}
