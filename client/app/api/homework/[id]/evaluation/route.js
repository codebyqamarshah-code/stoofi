import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Homework } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';

export const dynamic = 'force-dynamic';

async function handleEvaluate(req, { params }) {
  try {
    await connectDB();
    const { error } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin', 'Teacher']
    });
    if (error) return error;

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Homework not found' }, { status: 404 });
    }

    const body = await req.json();
    const evaluations = Array.isArray(body?.evaluations) ? body.evaluations : [];

    const sanitized = evaluations.map(ev => ({
      studentId: String(ev.studentId || ''),
      studentName: String(ev.studentName || ''),
      admissionNo: String(ev.admissionNo || ''),
      rollNo: String(ev.rollNo || ''),
      status: String(ev.status || 'Pending'),
      marksObtained: Math.max(0, Number(ev.marksObtained) || 0),
      teacherRemarks: String(ev.teacherRemarks || ''),
      evaluatedAt: new Date()
    }));

    const updated = await Homework.findByIdAndUpdate(
      id,
      { $set: { evaluations: sanitized } },
      { new: true }
    ).select('-fileData').lean();

    if (!updated) {
      return NextResponse.json({ success: false, message: 'Homework not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: updated,
      message: 'Evaluations saved successfully'
    });
  } catch (err) {
    console.error('API /homework/[id]/evaluation error:', err);
    return NextResponse.json({ success: false, message: err.message || 'Failed to save evaluations' }, { status: 500 });
  }
}

export async function PUT(req, ctx) {
  return handleEvaluate(req, ctx);
}

export async function PATCH(req, ctx) {
  return handleEvaluate(req, ctx);
}
