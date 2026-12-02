import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { PhoneCallLog } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function PATCH(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Call log not found' }, { status: 404 });
    }
    const existing = await PhoneCallLog.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Call log not found' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const nextStatus =
      body.followUpStatus ||
      (existing.followUpStatus === 'Completed' ? 'Pending' : 'Completed');
    existing.followUpStatus = nextStatus;
    existing.followUp = body.followUp || (nextStatus === 'Completed' ? 'Completed' : 'Yes');
    await existing.save();

    return NextResponse.json({
      success: true,
      data: existing,
      message: `Follow-up marked as ${nextStatus}`
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
