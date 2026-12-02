import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { WalletDeposit } from '@/lib/models';

export const dynamic = 'force-dynamic';

async function rejectDeposit(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Deposit not found' }, { status: 404 });
    }
    const body = await req.json().catch(() => ({}));
    const updated = await WalletDeposit.findByIdAndUpdate(
      id,
      {
        status: 'Rejected',
        reason: body.reason || '',
        approvedBy: auth.user.fullName || auth.user.username || 'Admin',
        approvalDate: new Date().toLocaleDateString('en-GB')
      },
      { new: true }
    );
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Deposit not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated, message: 'Deposit rejected' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req, ctx) {
  return rejectDeposit(req, ctx);
}

export async function PATCH(req, ctx) {
  return rejectDeposit(req, ctx);
}
