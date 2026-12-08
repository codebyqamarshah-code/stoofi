import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  FeesInvoice,
  FeePayment,
  PaymentAllocation,
  PaymentReceipt,
  StudentFeeLedger
} from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  generateNextSequenceCode,
  logFinancialAudit,
  parseFlexibleDate,
  roundMoney,
  sumMoney
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req, { params }) {
  try {
    const auth = await authorizeFeesRequest(req, 'view', { allowSelfStudentRead: true });
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const item = await FeesInvoice.findById(id).lean();
    if (!item) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    if (auth.isSelfStudentOnly && String(item.studentId || '') !== String(auth.user.referenceId || '')) {
      return NextResponse.json({ success: false, message: 'Access denied' }, { status: 403 });
    }

    const [allocations, receipts] = await Promise.all([
      PaymentAllocation.find({ invoiceId: item._id, status: 'Active' }).lean(),
      PaymentReceipt.find({ invoiceId: item._id, status: 'Issued' }).lean()
    ]);

    return NextResponse.json({
      success: true,
      data: {
        ...item,
        ...computeInvoiceTotals(item),
        allocations,
        receipts
      }
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req, { params }) {
  try {
    const body = await req.json();
    const action = String(body?.action || '').trim().toLowerCase();

    let requiredPerm = 'invoice';
    if (action === 'cancel') requiredPerm = 'cancelInvoice';
    else if (action === 'add_discount') requiredPerm = 'discount';
    else if (action === 'waive_fine') requiredPerm = 'fineWaive';

    const auth = await authorizeFeesRequest(req, requiredPerm);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const existing = await FeesInvoice.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    if (existing.status === 'Cancelled') {
      return NextResponse.json(
        { success: false, message: 'Cancelled invoices cannot be modified.' },
        { status: 400 }
      );
    }

    const prevSnapshot = {
      status: existing.status,
      subtotal: existing.subtotal ?? existing.amount,
      approvedDiscount: existing.approvedDiscount ?? existing.waiver,
      applicableFine: existing.applicableFine ?? existing.fine,
      netPayable: existing.netPayable,
      paid: existing.paid,
      balance: existing.balance
    };

    // 1. CANCEL AN INVOICE (only if no active confirmed payments exist!)
    if (action === 'cancel') {
      const reason = String(body.reason || '').trim();
      if (!reason) {
        return NextResponse.json(
          { success: false, message: 'Cancellation reason is required for audit trail.' },
          { status: 400 }
        );
      }

      const activePaymentCount = await FeePayment.countDocuments({
        invoiceId: existing._id,
        isReversed: { $ne: true },
        verificationStatus: 'Confirmed'
      });
      if ((existing.paid || 0) > 0 || activePaymentCount > 0) {
        return NextResponse.json(
          {
            success: false,
            message: 'Cannot cancel an invoice that already has confirmed payments. Reverse the payment(s) first.'
          },
          { status: 409 }
        );
      }

      existing.status = 'Cancelled';
      existing.cancelledAt = new Date();
      existing.cancelledBy = auth.user._id;
      existing.cancellationReason = reason;
      existing.balance = 0;
      existing.outstandingBalance = 0;
      existing.isLocked = true;
      await existing.save();

      if (prevSnapshot.status !== 'Draft' && (existing.netPayable || existing.amount || 0) > 0) {
        const entryNo = await generateNextSequenceCode('LED', 6);
        await StudentFeeLedger.create({
          entryNo,
          studentId: existing.studentId || null,
          admissionNo: existing.admissionNo || existing.student || 'N/A',
          studentName: existing.student || 'Student',
          sessionName: existing.sessionName || '',
          academicYear: existing.academicYear || String(new Date().getFullYear()),
          entryDate: new Date(),
          entryType: 'REVERSAL',
          debit: 0,
          credit: roundMoney(prevSnapshot.netPayable || prevSnapshot.subtotal || 0),
          runningBalance: 0,
          description: `Invoice Cancelled (${existing.invoiceNo || existing.challanNo}) — Reason: ${reason}`,
          relatedInvoiceId: existing._id,
          relatedInvoiceNo: existing.invoiceNo || existing.challanNo || '',
          performedBy: auth.user._id,
          performedByName: auth.user.fullName || auth.user.username,
          sourceKey: `CANCEL::${existing._id}`
        });
      }

      await logFinancialAudit({
        action: 'INVOICE_CANCELLED',
        module: 'FEES',
        user: auth.user,
        studentId: existing.studentId || null,
        referenceId: existing.invoiceNo || existing._id.toString(),
        amount: prevSnapshot.netPayable,
        previousValues: prevSnapshot,
        newValues: { status: 'Cancelled', reason },
        notes: `Cancelled invoice ${existing.invoiceNo || existing.challanNo}: ${reason}`
      });

      return NextResponse.json({
        success: true,
        data: existing,
        message: `Invoice ${existing.invoiceNo || existing.challanNo} cancelled cleanly.`
      });
    }

    // 2. FINALIZE DRAFT -> ISSUED
    if (action === 'issue_draft' && existing.status === 'Draft') {
      const totals = computeInvoiceTotals({
        subtotal: existing.subtotal ?? existing.amount,
        approvedDiscount: existing.approvedDiscount ?? existing.waiver ?? 0,
        applicableFine: existing.applicableFine ?? existing.fine ?? 0,
        allocatedPaid: existing.paid || 0,
        dueDate: existing.dueDate,
        status: 'Unpaid'
      });
      existing.status = totals.status;
      existing.isLocked = true;
      existing.netPayable = totals.netPayable;
      existing.balance = totals.balance;
      existing.outstandingBalance = totals.outstandingBalance;
      await existing.save();

      const entryNo = await generateNextSequenceCode('LED', 6);
      await StudentFeeLedger.create({
        entryNo,
        studentId: existing.studentId || null,
        admissionNo: existing.admissionNo || existing.student || 'N/A',
        studentName: existing.student || 'Student',
        sessionName: existing.sessionName || '',
        academicYear: existing.academicYear || String(new Date().getFullYear()),
        entryDate: existing.issueDate || new Date(),
        entryType: 'INVOICE',
        debit: totals.subtotal,
        credit: 0,
        runningBalance: 0,
        description: `Draft Issued: ${existing.feeType || 'Fee Invoice'} (${existing.invoiceNo})`,
        relatedInvoiceId: existing._id,
        relatedInvoiceNo: existing.invoiceNo || '',
        performedBy: auth.user._id,
        performedByName: auth.user.fullName || auth.user.username,
        sourceKey: `INV::${existing._id}`
      });

      await logFinancialAudit({
        action: 'DRAFT_INVOICE_ISSUED',
        module: 'FEES',
        user: auth.user,
        studentId: existing.studentId || null,
        referenceId: existing.invoiceNo || existing._id.toString(),
        amount: totals.netPayable,
        previousValues: prevSnapshot,
        newValues: { status: existing.status, netPayable: totals.netPayable },
        notes: `Draft ${existing.invoiceNo} converted to issued status (${existing.status}).`
      });

      return NextResponse.json({ success: true, data: existing, message: `Draft ${existing.invoiceNo} issued.` });
    }

    // 3. ISSUED INVOICES CANNOT HAVE HISTORICAL PRINCIPAL / LINE ITEMS SILENTLY OVERWRITTEN
    const isIssuedLocked = existing.status !== 'Draft';
    if (isIssuedLocked) {
      // Allow ONLY non-destructive metadata updates (dueDate, note) on issued invoices;
      // discounts & fines MUST go through /api/fees/adjustments so ledger & FeeDiscount history stay intact!
      const tryingAmountChange =
        body.amount !== undefined && roundMoney(body.amount) !== roundMoney(existing.amount || 0);
      const tryingItemsChange = Array.isArray(body.feeItems) && body.feeItems.length > 0;
      const tryingDirectPaidEdit =
        body.paid !== undefined && roundMoney(body.paid) !== roundMoney(existing.paid || 0);

      if (tryingAmountChange || tryingItemsChange || tryingDirectPaidEdit) {
        return NextResponse.json(
          {
            success: false,
            message: 'Issued invoices are locked to protect financial history. Use Concession/Fine Adjustment or Payment Collection/Reversal instead of overwriting amounts.'
          },
          { status: 400 }
        );
      }

      if (body.dueDate !== undefined) existing.dueDate = parseFlexibleDate(body.dueDate, existing.dueDate);
      if (body.note !== undefined) existing.note = String(body.note).trim();

      const refreshed = computeInvoiceTotals(existing);
      existing.status = refreshed.status;
      existing.balance = refreshed.balance;
      existing.outstandingBalance = refreshed.outstandingBalance;
      await existing.save();

      return NextResponse.json({
        success: true,
        data: existing,
        message: 'Invoice metadata updated (financial ledger amounts preserved).'
      });
    }

    // 4. DRAFT INVOICES: allow full editing before issuance
    let nextItems = existing.feeItems || [];
    if (Array.isArray(body.feeItems) && body.feeItems.length > 0) {
      nextItems = body.feeItems
        .filter(i => i && String(i.head || '').trim() && roundMoney(i.amount) >= 0)
        .map(i => ({
          feeTypeId: i.feeTypeId || null,
          head: String(i.head).trim(),
          category: String(i.category || '').trim(),
          amount: roundMoney(i.amount),
          isRecurring: i.isRecurring !== undefined ? Boolean(i.isRecurring) : true
        }));
    }

    const nextSubtotal = nextItems.length > 0
      ? sumMoney(nextItems.map(i => i.amount))
      : roundMoney(body.subtotal ?? body.amount ?? existing.subtotal ?? existing.amount ?? 0);

    const nextDiscount = roundMoney(body.approvedDiscount ?? body.waiver ?? existing.approvedDiscount ?? 0);
    const nextFine = roundMoney(body.applicableFine ?? body.fine ?? existing.applicableFine ?? 0);
    const nextDueDate = body.dueDate ? parseFlexibleDate(body.dueDate, existing.dueDate) : existing.dueDate;
    const nextIssueDate = body.date ? parseFlexibleDate(body.date, existing.issueDate) : existing.issueDate;

    const totals = computeInvoiceTotals({
      subtotal: nextSubtotal,
      approvedDiscount: nextDiscount,
      applicableFine: nextFine,
      allocatedPaid: 0,
      dueDate: nextDueDate,
      status: body.issueNow ? 'Unpaid' : 'Draft'
    });

    existing.feeItems = nextItems;
    if (body.feeType !== undefined) existing.feeType = String(body.feeType).trim();
    if (body.note !== undefined) existing.note = String(body.note).trim();
    existing.issueDate = nextIssueDate;
    existing.date = nextIssueDate;
    existing.dueDate = nextDueDate;
    existing.subtotal = totals.subtotal;
    existing.amount = totals.subtotal;
    existing.approvedDiscount = totals.approvedDiscount;
    existing.waiver = totals.approvedDiscount;
    existing.applicableFine = totals.applicableFine;
    existing.fine = totals.applicableFine;
    existing.netPayable = totals.netPayable;
    existing.balance = totals.balance;
    existing.outstandingBalance = totals.outstandingBalance;
    existing.status = body.issueNow ? totals.status : 'Draft';
    existing.isLocked = Boolean(body.issueNow);
    await existing.save();

    if (body.issueNow) {
      const entryNo = await generateNextSequenceCode('LED', 6);
      await StudentFeeLedger.create({
        entryNo,
        studentId: existing.studentId || null,
        admissionNo: existing.admissionNo || existing.student || 'N/A',
        studentName: existing.student || 'Student',
        sessionName: existing.sessionName || '',
        academicYear: existing.academicYear || String(new Date().getFullYear()),
        entryDate: existing.issueDate || new Date(),
        entryType: 'INVOICE',
        debit: totals.subtotal,
        credit: 0,
        runningBalance: 0,
        description: `Draft Issued: ${existing.feeType || 'Fee Invoice'} (${existing.invoiceNo})`,
        relatedInvoiceId: existing._id,
        relatedInvoiceNo: existing.invoiceNo || '',
        performedBy: auth.user._id,
        performedByName: auth.user.fullName || auth.user.username,
        sourceKey: `INV::${existing._id}`
      });
    }

    return NextResponse.json({
      success: true,
      data: existing,
      message: body.issueNow ? `Invoice ${existing.invoiceNo} issued successfully.` : 'Draft invoice updated successfully.'
    });
  } catch (error) {
    console.error('API /fees-invoice/[id] PUT error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  try {
    const auth = await authorizeFeesRequest(req, 'cancelInvoice');
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const existing = await FeesInvoice.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    if (existing.status !== 'Draft' || (existing.paid || 0) > 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Issued invoices or invoices with payments cannot be hard-deleted. Use Cancel Invoice instead to preserve financial audit history.'
        },
        { status: 409 }
      );
    }

    await FeesInvoice.findByIdAndDelete(id);
    await logFinancialAudit({
      action: 'DRAFT_INVOICE_DELETED',
      module: 'FEES',
      user: auth.user,
      studentId: existing.studentId || null,
      referenceId: existing.invoiceNo || existing._id.toString(),
      amount: existing.netPayable || existing.amount || 0,
      notes: `Draft invoice ${existing.invoiceNo || existing._id} deleted before issuance.`
    });

    return NextResponse.json({ success: true, data: {}, message: 'Draft invoice deleted successfully' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
