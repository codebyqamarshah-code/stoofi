import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { AdminSetup } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function PATCH(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Setup item not found' }, { status: 404 });
    }
    const existing = await AdminSetup.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Setup item not found' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    existing.status = body.status || (existing.status === 'Active' ? 'Inactive' : 'Active');
    await existing.save();

    return NextResponse.json({
      success: true,
      data: existing,
      message: `Status updated to ${existing.status}`
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
