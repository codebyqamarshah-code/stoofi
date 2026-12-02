import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { OnlineExam, OnlineExamResult } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Online exam not found' }, { status: 404 });
    }
    const exam = await OnlineExam.findById(id).lean();
    if (!exam) {
      return NextResponse.json({ success: false, message: 'Online exam not found' }, { status: 404 });
    }

    const existingResult = await OnlineExamResult.findOne({
      examId: exam._id,
      $or: [
        { userId: auth.user._id },
        ...(auth.user.referenceId ? [{ studentId: auth.user.referenceId }] : [])
      ]
    }).lean();

    let questions = exam.questions || [];
    if (auth.user.role === 'Student' && !existingResult) {
      questions = questions.map(q => ({
        _id: q._id,
        question: q.question,
        optionA: q.optionA,
        optionB: q.optionB,
        optionC: q.optionC,
        optionD: q.optionD,
        marks: q.marks
      }));
    }

    return NextResponse.json({
      success: true,
      data: {
        ...exam,
        questions,
        hasSubmitted: !!existingResult,
        submission: existingResult
      }
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Online exam not found' }, { status: 404 });
    }
    const body = await req.json();
    const payload = { ...body };
    if (Array.isArray(payload.questions)) {
      payload.totalMarks = payload.questions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0);
    }
    const updated = await OnlineExam.findByIdAndUpdate(id, payload, { new: true }).lean();
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Online exam not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  try {
    const auth = await authenticateRequest(req, { requireCanDelete: true });
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Online exam not found' }, { status: 404 });
    }
    const deleted = await OnlineExam.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Online exam not found' }, { status: 404 });
    }
    await OnlineExamResult.deleteMany({ examId: id }).catch(() => {});
    return NextResponse.json({ success: true, data: {} });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
