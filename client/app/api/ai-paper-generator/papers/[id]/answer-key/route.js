import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { AIPaper, AIPaperAnswerKey } from '@/lib/models';
import {
  authorizeAiPaperRequest,
  canAccessPaperRecord
} from '@/lib/aiPaperAuth';

export const dynamic = 'force-dynamic';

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
      return NextResponse.json({ success: false, message: 'Paper not found.' }, { status: 404 });
    }

    if (!canAccessPaperRecord(user, paper)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Access denied. Only authorized Administrators or the creating Teacher may access this Answer Key.'
        },
        { status: 403 }
      );
    }

    const answerKey = await AIPaperAnswerKey.findOne({ paperId: paper._id }).lean();
    if (!answerKey) {
      return NextResponse.json(
        { success: false, message: 'Answer key not found for this paper.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: answerKey
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/papers/[id]/answer-key error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to retrieve answer key.' },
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

    const paper = await AIPaper.findById(id).lean();
    if (!paper) {
      return NextResponse.json({ success: false, message: 'Paper not found.' }, { status: 404 });
    }

    if (!canAccessPaperRecord(user, paper)) {
      return NextResponse.json(
        { success: false, message: 'Access denied. You cannot modify this Answer Key.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    if (!Array.isArray(body.entries)) {
      return NextResponse.json(
        { success: false, message: 'entries array is required.' },
        { status: 400 }
      );
    }

    const updated = await AIPaperAnswerKey.findOneAndUpdate(
      { paperId: paper._id },
      {
        $set: {
          paperTitle: paper.paperTitle,
          subject: paper.subject,
          className: paper.className,
          totalMarks: paper.totalMarks,
          entries: body.entries,
          updatedBy: user._id
        }
      },
      { new: true, upsert: true }
    );

    return NextResponse.json({
      success: true,
      message: 'Answer key updated successfully.',
      data: updated
    });
  } catch (err) {
    console.error('PUT /api/ai-paper-generator/papers/[id]/answer-key error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to update answer key.' },
      { status: 500 }
    );
  }
}
