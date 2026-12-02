import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { VirtualClass } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function PATCH(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Record not found' }, { status: 404 });
    }
    const { status } = await req.json();
    if (!['Scheduled', 'Live', 'Completed', 'Cancelled'].includes(status)) {
      return NextResponse.json({ success: false, message: 'Invalid status' }, { status: 400 });
    }

    const updated = await VirtualClass.findByIdAndUpdate(id, { status }, { new: true }).lean();
    if (!updated) return NextResponse.json({ success: false, message: 'Record not found' }, { status: 404 });
    return NextResponse.json({ success: true, message: `Status updated to ${status}`, data: updated });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
