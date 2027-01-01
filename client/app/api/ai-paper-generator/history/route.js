import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { AIPaper, AIPaperHistory } from '@/lib/models';
import {
  authorizeAiPaperRequest,
  canAccessPaperRecord
} from '@/lib/aiPaperAuth';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const action = String(searchParams.get('action') || '').trim();
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') || '60', 10)));

    const query = {};
    if (user.role === 'Teacher') {
      query.performedBy = user._id;
    }
    if (action && action !== 'All') {
      query.action = action;
    }

    const logs = await AIPaperHistory.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return NextResponse.json({
      success: true,
      data: logs
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/history error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to load paper history.' },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json();
    const { paperId, action } = body || {};

    if (!['EXPORTED_PAPER_PDF', 'EXPORTED_ANSWER_KEY_PDF'].includes(action)) {
      return NextResponse.json({ success: false, message: 'Invalid history event type.' }, { status: 400 });
    }
    if (!paperId || !mongoose.Types.ObjectId.isValid(String(paperId))) {
      return NextResponse.json({ success: false, message: 'Valid paperId is required.' }, { status: 400 });
    }

    const paper = await AIPaper.findById(paperId).lean();
    if (!paper || !canAccessPaperRecord(user, paper)) {
      return NextResponse.json({ success: false, message: 'Access denied.' }, { status: 403 });
    }

    const actorName =
      user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username || user.role;

    const entry = await AIPaperHistory.create({
      paperId: paper._id,
      textbookId: paper.textbookId,
      action,
      paperTitle: paper.paperTitle,
      subject: paper.subject,
      className: paper.className,
      academicSession: paper.academicSession,
      totalMarks: paper.totalMarks,
      difficulty: paper.difficulty,
      language: paper.language,
      aiProvider: paper.aiProvider,
      aiModel: paper.aiModel,
      notes:
        action === 'EXPORTED_ANSWER_KEY_PDF'
          ? 'Downloaded confidential Teacher Answer Key PDF.'
          : 'Downloaded / Printed Examination Paper PDF.',
      performedBy: user._id,
      performedByName: actorName,
      performedByRole: user.role
    });

    return NextResponse.json({ success: true, data: entry }, { status: 201 });
  } catch (err) {
    console.error('POST /api/ai-paper-generator/history error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to record history entry.' },
      { status: 500 }
    );
  }
}
