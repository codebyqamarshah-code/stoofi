import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { OnlineExam, OnlineExamResult, Student } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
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

    const { answers = {} } = await req.json();
    const user = auth.user;
    let student = null;
    if (user.referenceId) {
      student = await Student.findById(user.referenceId).lean();
    } else if (user.email) {
      student = await Student.findOne({ email: user.email }).lean();
    }

    let score = 0;
    let totalMarks = 0;
    let correctCount = 0;
    let wrongCount = 0;
    const questions = exam.questions || [];

    questions.forEach((q, idx) => {
      const qMarks = Number(q.marks) || 1;
      totalMarks += qMarks;
      const chosen = answers[String(q._id)] || answers[String(idx)];
      if (chosen && String(chosen).toUpperCase() === String(q.correctAnswer).toUpperCase()) {
        score += qMarks;
        correctCount++;
      } else {
        wrongCount++;
      }
    });

    const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
    const minPass = Number(exam.minPercentage) || 50;
    const status = percentage >= minPass ? 'Passed' : 'Failed';

    const resultData = {
      examId: exam._id,
      examTitle: exam.title,
      studentId: student?._id,
      userId: user._id,
      studentName: student ? `${student.firstName} ${student.lastName || ''}`.trim() : (user.fullName || user.username || 'Student'),
      admissionNo: student?.admissionNo || '',
      rollNo: student?.rollNo || '',
      className: student?.className || exam.classId || '',
      section: student?.section || exam.sectionId || '',
      answers,
      totalQuestions: questions.length,
      correctCount,
      wrongCount,
      score,
      totalMarks,
      percentage,
      status,
      submittedAt: new Date()
    };

    const existing = await OnlineExamResult.findOne({
      examId: exam._id,
      $or: [
        { userId: user._id },
        ...(student?._id ? [{ studentId: student._id }] : [])
      ]
    });

    const saved = existing
      ? await OnlineExamResult.findByIdAndUpdate(existing._id, resultData, { new: true })
      : await OnlineExamResult.create(resultData);

    return NextResponse.json({ success: true, message: 'Exam submitted successfully', data: saved });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
