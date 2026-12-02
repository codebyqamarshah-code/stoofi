import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { WalletDeposit, WalletTransaction } from '@/lib/models';

export const dynamic = 'force-dynamic';

async function approveDeposit(req, { params }) {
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
        status: 'Approved',
        notes: body.notes || '',
        approvedBy: auth.user.fullName || auth.user.username || 'Admin',
        approvalDate: new Date().toLocaleDateString('en-GB')
      },
      { new: true }
    );
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Deposit not found' }, { status: 404 });
    }

    await WalletTransaction.create({
      date: updated.date || new Date().toISOString().split('T')[0],
      student: updated.student,
      admNo: updated.admNo || '',
      type: 'Deposit',
      method: updated.method || 'Cash',
      amount: Math.abs(Number(updated.amount) || 0),
      ref: updated.receipt || `DEP-${Date.now()}`,
      status: 'Completed'
    }).catch(() => {});

    return NextResponse.json({ success: true, data: updated, message: 'Deposit approved successfully' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req, ctx) {
  return approveDeposit(req, ctx);
}

export async function PATCH(req, ctx) {
  return approveDeposit(req, ctx);
}
