import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  FeePayment,
  PaymentAllocation,
  PaymentReceipt,
  FeesInvoice,
  StudentFeeLedger,
  Income,
  BankAccount,
  BankPayment
} from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  fromPaisa,
  generateNextSequenceCode,
  logFinancialAudit,
  roundMoney,
  runSafeFinancialTransaction,
  toPaisa
} from '@/lib/feesEngine';
import { calculateAccountLiveBalance } from '@/lib/accountCalculations';

export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  try {
    const auth = await authorizeFeesRequest(req, 'reversePayment');
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const reason = String(body.reason || '').trim();

    if (!reason) {
      return NextResponse.json(
        { success: false, message: 'A reversal reason is required for financial audit compliance.' },
        { status: 400 }
      );
    }

    const payment = await FeePayment.findById(id);
    if (!payment) {
      return NextResponse.json({ success: false, message: 'Payment record not found.' }, { status: 404 });
    }
    if (payment.isReversed || payment.verificationStatus === 'Reversed') {
      return NextResponse.json(
        { success: false, message: 'This payment has already been reversed.' },
        { status: 409 }
      );
    }

    const reversedAmount = roundMoney(payment.netAmount || payment.amount || 0);

    await runSafeFinancialTransaction(async (session) => {
      const txOpts = session ? { session } : {};

      // 1. Mark FeePayment reversed
      payment.isReversed = true;
      payment.verificationStatus = 'Reversed';
      payment.reversedAt = new Date();
      payment.reversedBy = auth.user._id;
      payment.reversalReason = reason;
      await payment.save(txOpts);

      // 2. Void Official Receipt(s)
      await PaymentReceipt.updateMany(
        { paymentId: payment._id },
        { $set: { status: 'Voided' } },
        txOpts
      );

      // 3. Reverse PaymentAllocations and recompute every impacted FeesInvoice
      const allocs = await PaymentAllocation.find({ paymentId: payment._id, status: 'Active' }, null, txOpts);
      const impactedInvoiceIds = new Set(allocs.map(a => String(a.invoiceId)));
      if (payment.invoiceId) impactedInvoiceIds.add(String(payment.invoiceId));
      for (const inlineA of payment.allocations || []) {
        if (inlineA.invoiceId) impactedInvoiceIds.add(String(inlineA.invoiceId));
      }

      if (allocs.length > 0) {
        await PaymentAllocation.updateMany(
          { paymentId: payment._id, status: 'Active' },
          { $set: { status: 'Reversed' } },
          txOpts
        );
      }

      for (const invId of impactedInvoiceIds) {
        const inv = await FeesInvoice.findById(invId, null, txOpts);
        if (!inv) continue;

        let deductedAmt = 0;
        const matchedAlloc = allocs.filter(a => String(a.invoiceId) === String(inv._id));
        if (matchedAlloc.length > 0) {
          deductedAmt = matchedAlloc.reduce((s, a) => fromPaisa(toPaisa(s) + toPaisa(a.allocatedAmount)), 0);
        } else {
          const inlineMatch = (payment.allocations || []).filter(a => String(a.invoiceId) === String(inv._id));
          deductedAmt = inlineMatch.length > 0
            ? inlineMatch.reduce((s, a) => fromPaisa(toPaisa(s) + toPaisa(a.allocatedAmount)), 0)
            : reversedAmount;
        }

        const nextPaid = fromPaisa(Math.max(0, toPaisa(inv.paid || 0) - toPaisa(deductedAmt)));
        const totals = computeInvoiceTotals({
          subtotal: inv.subtotal ?? inv.amount,
          approvedDiscount: inv.approvedDiscount ?? inv.waiver ?? 0,
          applicableFine: inv.applicableFine ?? inv.fine ?? 0,
          allocatedPaid: nextPaid,
          creditApplied: inv.creditApplied || 0,
          dueDate: inv.dueDate,
          status: inv.status === 'Cancelled' ? 'Cancelled' : undefined
        });

        inv.paid = totals.paid;
        inv.allocatedPaid = totals.paid;
        inv.balance = totals.balance;
        inv.outstandingBalance = totals.outstandingBalance;
        inv.status = totals.status;
        inv.adjustmentHistory = inv.adjustmentHistory || [];
        inv.adjustmentHistory.push({
          type: 'REVERSAL',
          amount: deductedAmt,
          reason: `Payment ${payment.receiptNo || payment._id} reversed: ${reason}`,
          performedBy: auth.user._id,
          performedByName: auth.user.fullName || auth.user.username,
          date: new Date()
        });
        await inv.save(txOpts);
      }

      // 4. Void linked Accounts Income & recalculate BankAccount balance
      if (payment.incomeId) {
        const inc = await Income.findById(payment.incomeId, null, txOpts);
        if (inc && inc.status !== 'Void') {
          inc.status = 'Void';
          inc.description = `${inc.description || ''} | VOIDED (${reason})`.trim();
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

      // 5. Mark linked BankPayment reversed if originating from bank deposit
      if (payment.bankPaymentId) {
        await BankPayment.findByIdAndUpdate(
          payment.bankPaymentId,
          {
            $set: {
              status: 'Reversed',
              reversalReason: reason,
              allocationStatus: 'Reversed',
              allocatedAmount: 0,
              advanceAmount: 0
            }
          },
          txOpts
        );
      }

      // 6. Append debit REVERSAL entry in StudentFeeLedger
      if (reversedAmount > 0) {
        const entryNo = await generateNextSequenceCode('LED', 6, session);
        await StudentFeeLedger.create([{
          entryNo,
          studentId: payment.student || null,
          admissionNo: payment.admissionNo || payment.studentName || 'N/A',
          studentName: payment.studentName || 'Student',
          entryDate: new Date(),
          entryType: 'REVERSAL',
          debit: roundMoney(payment.allocatedAmount || reversedAmount),
          credit: 0,
          runningBalance: 0,
          description: `Payment Reversed (${payment.receiptNo || payment._id}) — Reason: ${reason}`,
          relatedInvoiceId: payment.invoiceId || null,
          relatedInvoiceNo: payment.invoiceNo || '',
          relatedPaymentId: payment._id,
          receiptNo: payment.receiptNo || '',
          performedBy: auth.user._id,
          performedByName: auth.user.fullName || auth.user.username,
          sourceKey: `REV::${payment._id}`
        }], txOpts);
      }

      await logFinancialAudit({
        action: 'PAYMENT_REVERSED',
        module: 'FEES',
        user: auth.user,
        studentId: payment.student || null,
        referenceId: payment.receiptNo || payment._id.toString(),
        amount: reversedAmount,
        paymentMethod: payment.paymentMethod,
        newValues: { status: 'Reversed', reason },
        notes: `Reversed confirmed receipt ${payment.receiptNo || payment._id} (Rs. ${reversedAmount.toLocaleString()}). Reason: ${reason}`
      }, session);
    });

    return NextResponse.json({
      success: true,
      message: `Payment ${payment.receiptNo || payment._id} reversed and invoice balances recalculated cleanly.`
    });
  } catch (error) {
    console.error('API /fees/payments/[id]/reverse error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Payment reversal failed' }, { status: 500 });
  }
}
