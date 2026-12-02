import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { PostalDispatch } from '@/lib/models';

export const dynamic = 'force-dynamic';

const ALLOWED_STATUSES = ['Dispatched', 'In Transit', 'Delivered', 'Returned', 'Cancelled'];

export async function PATCH(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Dispatch record not found' }, { status: 404 });
    }
    const body = await req.json();
    if (!ALLOWED_STATUSES.includes(body.status)) {
      return NextResponse.json({ success: false, message: 'Invalid dispatch status' }, { status: 400 });
    }

    const update = { status: body.status };
    if (body.status === 'Delivered') {
      if (body.deliveryDate) update.deliveryDate = body.deliveryDate;
      if (body.deliveredBy !== undefined) update.deliveredBy = body.deliveredBy;
      if (body.deliveryRemarks !== undefined) update.deliveryRemarks = body.deliveryRemarks;
    } else if (body.status === 'Returned') {
      if (body.returnDate) update.returnDate = body.returnDate;
      if (body.returnReason !== undefined) update.returnReason = body.returnReason;
      if (body.returnRemarks !== undefined) update.returnRemarks = body.returnRemarks;
    }

    const updated = await PostalDispatch.findByIdAndUpdate(id, update, { new: true }).lean();
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Dispatch record not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated, message: `Dispatch updated to ${body.status}` });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
