import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  BankPayment,
  FeePayment,
  FeesInvoice,
  PaymentAllocation,
  PaymentReceipt,
  StudentFeeLedger,
  Income,
  BankAccount
} from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  deriveBillingMonth,
  fromPaisa,
  generateNextSequenceCode,
  logFinancialAudit,
  parseFlexibleDate,
  recordConfirmedFeePayment,
  roundMoney,
  runSafeFinancialTransaction,
  toPaisa
} from '@/lib/feesEngine';
import { calculateAccountLiveBalance } from '@/lib/accountCalculations';

export const dynamic = 'force-dynamic';

export async function PUT(req, { params }) {
  try {
    const body = await req.json();
    const action = String(body.action || body.status || '').trim().toLowerCase();
    const requiredPerm = action === 'reverse' || action === 'reversed' ? 'reversePayment' : 'bankVerify';

    const auth = await authorizeFeesRequest(req, requiredPerm);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const bp = await BankPayment.findById(id);
    if (!bp) {
      return NextResponse.json({ success: false, message: 'Bank payment not found.' }, { status: 404 });
    }

    // =========================================================================
    // 1. APPROVE PENDING BANK DEPOSIT -> ATOMIC ALLOCATION + RECEIPT + LEDGER
    // =========================================================================
    if (action === 'approve' || action === 'approved') {
      if (bp.status === 'Approved') {
        return NextResponse.json(
          { success: false, message: 'This bank payment has already been approved and allocated. Duplicate approval blocked.' },
          { status: 409 }
        );
      }
      if (bp.status === 'Reversed') {
        return NextResponse.json(
          { success: false, message: 'Reversed bank payments cannot be re-approved. Create a new submission if needed.' },
          { status: 400 }
        );
      }

      const targetInvoiceId = body.invoiceId || bp.invoiceId || null;
      const customAllocations = Array.isArray(body.allocations) ? body.allocations : [];
      const allowAdvanceCredit = Boolean(body.allocateAsAdvanceCredit ?? body.allowAdvanceCredit ?? (!targetInvoiceId && customAllocations.length === 0));

      // Guard against accidentally altering future-period invoices if caller explicitly binds same period
      if (targetInvoiceId) {
        const inv = await FeesInvoice.findById(targetInvoiceId).lean();
        if (!inv || inv.status === 'Cancelled') {
          return NextResponse.json({ success: false, message: 'Target invoice not found or cancelled.' }, { status: 404 });
        }
      }

      const result = await recordConfirmedFeePayment({
        studentId: bp.studentId || null,
        admissionNo: bp.admissionNo || '',
        studentName: bp.studentName || '',
        className: bp.className || '',
        section: bp.section || '',
        invoiceId: customAllocations.length === 0 ? targetInvoiceId : null,
        allocations: customAllocations,
        paidAmount: roundMoney(bp.amount),
        paymentMethod: 'Bank Deposit',
        bankName: bp.bankName || '',
        bankAccountId: body.bankAccountId || bp.bankAccountId || null,
        transactionRef: bp.transactionId || '',
        proofAttachment: bp.file || '',
        paymentDate: parseFlexibleDate(bp.date || bp.createdAt, new Date()),
        remarks: body.note || bp.note || `Verified Bank Deposit (${bp.bankName} • Ref: ${bp.transactionId})`,
        allowAdvanceCredit,
        bankPaymentId: bp._id,
        collectedByUser: auth.user
      });

      const allocatedTotal = roundMoney(result.feePayment?.allocatedAmount || 0);
      const advanceTotal = roundMoney(result.unallocatedCredit || 0);
      let allocationStatus = 'Allocated';
      if (advanceTotal > 0 && allocatedTotal === 0) allocationStatus = 'Advance Credit';
      else if (advanceTotal > 0 && allocatedTotal > 0) allocationStatus = 'Partially Allocated';

      bp.status = 'Approved';
      bp.billingMonth = bp.billingMonth || deriveBillingMonth(bp.date || bp.createdAt);
      bp.invoiceId = result.allocations[0]?.invoiceId || targetInvoiceId || null;
      bp.invoiceNo = result.allocations.map(a => a.invoiceNo).filter(Boolean).join(', ');
      bp.feePaymentId = result.feePayment?._id || null;
      bp.paymentId = result.feePayment?._id || null;
      bp.receiptId = result.receipt?._id || null;
      bp.receiptNo = result.receipt?.receiptNo || '';
      bp.bankAccountId = body.bankAccountId || bp.bankAccountId || null;
      bp.allocationStatus = allocationStatus;
      bp.allocatedAmount = allocatedTotal;
      bp.advanceAmount = advanceTotal;
      bp.alreadyCountedInInvoice = true;
      bp.verifiedBy = auth.user._id;
      bp.verifiedByName = auth.user.fullName || auth.user.username;
      bp.verifiedAt = new Date();
      bp.rejectionReason = '';
      await bp.save();

      return NextResponse.json({
        success: true,
        data: { bankPayment: bp, payment: result.feePayment, receipt: result.receipt, allocations: result.allocations },
        message: `Bank deposit approved! Official Receipt ${bp.receiptNo} issued (${allocationStatus}).`
      });
    }

    // =========================================================================
    // 2. REJECT PENDING BANK DEPOSIT (REQUIRES MANDATORY REASON)
    // =========================================================================
    if (action === 'reject' || action === 'rejected') {
      if (bp.status === 'Approved') {
        return NextResponse.json(
          { success: false, message: 'Approved bank deposits cannot be rejected directly. Use Reversal instead.' },
          { status: 409 }
        );
      }
      const rejectionReason = String(body.rejectionReason || body.reason || '').trim();
      if (!rejectionReason) {
        return NextResponse.json(
          { success: false, message: 'A rejection reason is required when rejecting a bank deposit.' },
          { status: 400 }
        );
      }

      bp.status = 'Rejected';
      bp.rejectionReason = rejectionReason;
      bp.verifiedBy = auth.user._id;
      bp.verifiedByName = auth.user.fullName || auth.user.username;
      bp.verifiedAt = new Date();
      bp.allocationStatus = 'Unallocated';
      bp.allocatedAmount = 0;
      bp.advanceAmount = 0;
      await bp.save();

      await logFinancialAudit({
        action: 'BANK_PAYMENT_REJECTED',
        module: 'FEES',
        user: auth.user,
        studentId: bp.studentId || null,
        referenceId: bp.transactionId || bp._id.toString(),
        amount: bp.amount,
        paymentMethod: 'Bank Deposit',
        newValues: { status: 'Rejected', rejectionReason },
        notes: `Rejected bank deposit Rs. ${Number(bp.amount).toLocaleString()} (Ref: ${bp.transactionId}). Reason: ${rejectionReason}`
      });

      return NextResponse.json({
        success: true,
        data: bp,
        message: 'Bank payment rejected. Student balance remains unchanged and no receipt was issued.'
      });
    }

    // =========================================================================
    // 3. REVERSE AN APPROVED BANK DEPOSIT
    // =========================================================================
    if (action === 'reverse' || action === 'reversed') {
      if (bp.status !== 'Approved') {
        return NextResponse.json(
          { success: false, message: 'Only Approved bank deposits can be reversed.' },
          { status: 400 }
        );
      }
      const reversalReason = String(body.reversalReason || body.reason || '').trim();
      if (!reversalReason) {
        return NextResponse.json(
          { success: false, message: 'Reversal reason is required.' },
          { status: 400 }
        );
      }

      await runSafeFinancialTransaction(async (session) => {
        const txOpts = session ? { session } : {};
        const linkedPayId = bp.feePaymentId || bp.paymentId;
        const payment = linkedPayId
          ? await FeePayment.findById(linkedPayId, null, txOpts)
          : await FeePayment.findOne({ bankPaymentId: bp._id, isReversed: { $ne: true } }, null, txOpts);
        if (payment && !payment.isReversed) {
            payment.isReversed = true;
            payment.verificationStatus = 'Reversed';
            payment.reversedAt = new Date();
            payment.reversedBy = auth.user._id;
            payment.reversalReason = reversalReason;
            await payment.save(txOpts);

            await PaymentReceipt.updateMany({ paymentId: payment._id }, { $set: { status: 'Voided' } }, txOpts);
            const allocs = await PaymentAllocation.find({ paymentId: payment._id, status: 'Active' }, null, txOpts);
            await PaymentAllocation.updateMany({ paymentId: payment._id, status: 'Active' }, { $set: { status: 'Reversed' } }, txOpts);

            for (const a of allocs) {
              const inv = await FeesInvoice.findById(a.invoiceId, null, txOpts);
              if (inv) {
                const nextPaid = fromPaisa(Math.max(0, toPaisa(inv.paid || 0) - toPaisa(a.allocatedAmount)));
                const totals = computeInvoiceTotals({
                  subtotal: inv.subtotal ?? inv.amount,
                  approvedDiscount: inv.approvedDiscount ?? inv.waiver ?? 0,
                  applicableFine: inv.applicableFine ?? inv.fine ?? 0,
                  allocatedPaid: nextPaid,
                  creditApplied: inv.creditApplied || 0,
                  dueDate: inv.dueDate
                });
                inv.paid = totals.paid;
                inv.allocatedPaid = totals.paid;
                inv.balance = totals.balance;
                inv.outstandingBalance = totals.outstandingBalance;
                inv.status = totals.status;
                await inv.save(txOpts);
              }
            }

            if (payment.incomeId) {
              const inc = await Income.findById(payment.incomeId, null, txOpts);
              if (inc && inc.status !== 'Void') {
                inc.status = 'Void';
                await inc.save(txOpts);
                if (inc.bankAccountId) {
                  const bank = await BankAccount.findById(inc.bankAccountId, null, txOpts);
                  if (bank) {
                    bank.currentBalance = await calculateAccountLiveBalance(bank._id, bank.openingBalance || 0);
                    await bank.save(txOpts);
                  }
                }
              }
            }

            const entryNo = await generateNextSequenceCode('LED', 6, session);
            await StudentFeeLedger.create([{
              entryNo,
              studentId: bp.studentId || null,
              admissionNo: bp.admissionNo || bp.studentName || 'N/A',
              studentName: bp.studentName || 'Student',
              entryDate: new Date(),
              entryType: 'REVERSAL',
              debit: roundMoney(bp.amount || payment.netAmount || bp.allocatedAmount || 0),
              credit: 0,
              runningBalance: 0,
              description: `Bank Deposit Reversed (${bp.receiptNo || bp.transactionId}) — Reason: ${reversalReason}`,
              relatedInvoiceId: bp.invoiceId || null,
              relatedInvoiceNo: bp.invoiceNo || '',
              relatedPaymentId: payment._id,
              receiptNo: bp.receiptNo || '',
              performedBy: auth.user._id,
              performedByName: auth.user.fullName || auth.user.username,
              sourceKey: `BPREV::${bp._id}`
            }], txOpts);
          }

        await logFinancialAudit({
          action: 'BANK_PAYMENT_REVERSED',
          module: 'FEES',
          user: auth.user,
          studentId: bp.studentId || null,
          referenceId: bp.transactionId || bp._id.toString(),
          amount: bp.amount,
          paymentMethod: 'Bank Deposit',
          newValues: { status: 'Reversed', reversalReason },
          notes: `Reversed verified bank deposit (${bp.transactionId}): ${reversalReason}`
        }, session);

        bp.status = 'Reversed';
        bp.reversalReason = reversalReason;
        bp.allocationStatus = 'Reversed';
        bp.allocatedAmount = 0;
        bp.advanceAmount = 0;
        bp.alreadyCountedInInvoice = false;
        await bp.save(txOpts);
      });

      return NextResponse.json({
        success: true,
        data: bp,
        message: 'Bank deposit reversed cleanly and student invoice balances restored.'
      });
    }

    return NextResponse.json(
      { success: false, message: 'Invalid bank payment action. Expected approve, reject, or reverse.' },
      { status: 400 }
    );
  } catch (error) {
    console.error('API /bank-payment/[id] PUT error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Bank verification failed' }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  try {
    const auth = await authorizeFeesRequest(req, 'cancelInvoice');
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const existing = await BankPayment.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Bank payment not found' }, { status: 404 });
    }

    if (existing.status === 'Approved' || existing.paymentId) {
      return NextResponse.json(
        {
          success: false,
          message: 'Approved bank deposits linked to receipts/payments cannot be deleted. Reverse them instead to preserve audit history.'
        },
        { status: 409 }
      );
    }

    await BankPayment.findByIdAndDelete(id);
    await logFinancialAudit({
      action: 'BANK_PAYMENT_DELETED',
      module: 'FEES',
      user: auth.user,
      studentId: existing.studentId || null,
      referenceId: existing.transactionId || existing._id.toString(),
      amount: existing.amount,
      notes: `Deleted unverified (${existing.status}) bank payment record.`
    });

    return NextResponse.json({ success: true, data: {}, message: 'Unverified bank payment deleted.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
