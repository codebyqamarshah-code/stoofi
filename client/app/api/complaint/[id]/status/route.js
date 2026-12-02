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
    const body = await req.json();
    const update = {};
    if (body.status) update.status = body.status;
    if (body.actionTaken !== undefined) update.actionTaken = body.actionTaken;
    if (body.resolutionNotes !== undefined) update.resolutionNotes = body.resolutionNotes;
    if (body.resolvedBy !== undefined) update.resolvedBy = body.resolvedBy;
    if (body.status === 'Resolved' || body.status === 'Closed') {
      update.resolvedDate = new Date().toISOString().split('T')[0];
    }

    const updated = await Complaint.findByIdAndUpdate(id, update, { new: true }).lean();
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Complaint not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated, message: 'Complaint status updated successfully' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
