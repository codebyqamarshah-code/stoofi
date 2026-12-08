import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  authorizeFeesRequest,
  ensureFeesSystemBootstrapped,
  recordConfirmedFeePayment,
  roundMoney
} from '@/lib/feesEngine';
import { createAuthoritativeInvoice } from '@/lib/feesInvoiceHelper';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'collect');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();

    const {
      studentId = null,
      studentName = '',
      admissionNo = '',
      className = '',
      section = '',
      feeType = 'Tuition Fee',
      amount = 0,
      fine = 0,
      discount = 0,
      paidAmount = 0,
      paymentMethod = 'Cash',
      paymentDate = new Date(),
      transactionRef = '',
      remarks = '',
      invoiceId = null
    } = body || {};

    const numPaid = roundMoney(paidAmount);
    if (numPaid <= 0) {
      return NextResponse.json({ success: false, message: 'Paid amount must be greater than 0' }, { status: 400 });
    }

    const numDiscount = Math.max(0, roundMoney(discount));
    if (numDiscount > 0) {
      if (!auth.perms?.discount) {
        return NextResponse.json({ success: false, message: 'Permission denied: cannot apply discount.' }, { status: 403 });
      }
      const maxLim = Number(auth.perms?.maxDiscountAmount ?? 10000);
      if (numDiscount > maxLim) {
        return NextResponse.json({ success: false, message: `Discount exceeds limit (Rs. ${maxLim.toLocaleString()}).` }, { status: 403 });
      }
    }

    // If caller didn't pass an existing invoiceId and wants an on-the-spot invoice created for this amount
    if (!invoiceId && roundMoney(amount) > 0) {
      const created = await createAuthoritativeInvoice({
        payload: {
          studentId,
          admissionNo,
          student: studentName,
          className,
          section,
          feeType,
          subtotal: roundMoney(amount),
          amount: roundMoney(amount),
          approvedDiscount: numDiscount,
          applicableFine: Math.max(0, roundMoney(fine)),
          paid: numPaid,
          paymentMethod,
          transactionRef,
          date: paymentDate,
          note: remarks || 'Collected via Accountant Portal'
        },
        user: auth.user,
        perms: auth.perms,
        allowDuplicate: true,
        allowImmediateCollect: true
      });

      return NextResponse.json({
        success: true,
        message: 'Fee payment collected successfully',
        receipt: created.receipt ? {
          ...created.receipt,
          remainingBalance: created.invoice?.balance || 0,
          status: created.invoice?.status || 'Paid'
        } : {
          receiptNo: created.invoice?.invoiceNo,
          invoiceId: created.invoice?._id,
          studentName,
          admissionNo,
          className,
          section,
          feeType,
          paidAmount: numPaid,
          remainingBalance: created.invoice?.balance || 0,
          paymentMethod,
          paymentDate,
          status: created.invoice?.status || 'Paid'
        }
      });
    }

    const res = await recordConfirmedFeePayment({
      studentId,
      admissionNo,
      studentName,
      className,
      section,
      invoiceId,
      paidAmount: numPaid,
      discount: numDiscount,
      fine: Math.max(0, roundMoney(fine)),
      paymentMethod,
      transactionRef,
      paymentDate,
      remarks: remarks || 'Collected via Accountant Portal',
      allowAdvanceCredit: true,
      collectedByUser: auth.user
    });

    return NextResponse.json({
      success: true,
      message: 'Fee payment collected successfully',
      receipt: {
        ...(res.receipt?.toObject ? res.receipt.toObject() : res.receipt),
        paymentId: res.feePayment?._id,
        invoiceId: res.updatedInvoice?._id || invoiceId,
        studentName,
        admissionNo,
        className,
        section,
        feeType,
        paidAmount: numPaid,
        remainingBalance: res.updatedInvoice?.balance ?? 0,
        paymentMethod,
        paymentDate,
        transactionRef,
        remarks,
        status: res.updatedInvoice?.status || 'Paid'
      }
    });
  } catch (error) {
    console.error('API /accountant/fees/collect error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Fee collection failed' }, { status: 400 });
  }
}
