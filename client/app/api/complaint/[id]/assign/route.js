import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { Complaint } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function PATCH(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Complaint not found' }, { status: 404 });
    }
    const { assignedTo } = await req.json();
    const updated = await Complaint.findByIdAndUpdate(
      id,
      { assignedTo: String(assignedTo || '').trim() },
      { new: true }
    ).lean();
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Complaint not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated, message: 'Complaint assigned successfully' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
