import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { Homework } from '@/lib/models';

export const dynamic = 'force-dynamic';

async function handleEvaluate(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Homework not found' }, { status: 404 });
    }
    const { evaluations } = await req.json();
    const hw = await Homework.findByIdAndUpdate(
      id,
      { evaluations: Array.isArray(evaluations) ? evaluations : [] },
      { new: true }
    ).lean();
    if (!hw) {
      return NextResponse.json({ success: false, message: 'Homework not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: hw, message: 'Homework evaluations saved successfully' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req, ctx) {
  return handleEvaluate(req, ctx);
}

export async function PATCH(req, ctx) {
  return handleEvaluate(req, ctx);
}
