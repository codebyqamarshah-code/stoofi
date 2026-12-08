import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  authorizeFeesRequest,
  ensureFeesSystemBootstrapped,
  recordConfirmedFeePayment,
  roundMoney
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'collect');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();
    const { studentId, admissionNo, studentName, invoiceId, amount, paymentMethod, note } = body || {};

    const numAmt = roundMoney(amount);
    if (numAmt <= 0) {
      return NextResponse.json({ success: false, message: 'Valid amount is required' }, { status: 400 });
    }

    const result = await recordConfirmedFeePayment({
      studentId: studentId || null,
      admissionNo: admissionNo || '',
      studentName: studentName || 'Student',
      invoiceId: invoiceId || null,
      paidAmount: numAmt,
      paymentMethod: paymentMethod || 'Cash',
      remarks: note || 'Quick Fee Collection',
      allowAdvanceCredit: true,
      collectedByUser: auth.user
    });

    return NextResponse.json({ success: true, data: result.feePayment, receipt: result.receipt }, { status: 201 });
  } catch (error) {
    console.error('API /dashboard/collect-fee error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Error collecting fee' }, { status: 500 });
  }
}
