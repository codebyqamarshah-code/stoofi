import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  FeesInvoice,
  FeeDiscount,
  StudentFeeLedger,
  Student
} from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  generateNextSequenceCode,
  logFinancialAudit,
  roundMoney,
  toPaisa,
  fromPaisa
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view');
    if (auth.error) return auth.error;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const itemType = searchParams.get('itemType') || '';
    const search = (searchParams.get('search') || '').trim();

    const query = {};
    if (itemType && itemType !== 'ALL') query.itemType = itemType;
    if (search) {
      query.$or = [
        { studentName: { $regex: search, $options: 'i' } },
        { admissionNo: { $regex: search, $options: 'i' } },
        { invoiceNo: { $regex: search, $options: 'i' } },
        { reason: { $regex: search, $options: 'i' } }
      ];
    }

    const records = await FeeDiscount.find(query).sort({ createdAt: -1 }).limit(300).lean();
    return NextResponse.json({ success: true, data: records });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * Applies an authorized Discount / Scholarship / Late Fine / Fine Waiver to an invoice.
 */
export async function POST(req) {
  try {
    const body = await req.json();
    const {
      invoiceId,
      itemType = 'Discount', // 'Discount' | 'Scholarship' | 'Fine' | 'FineWaiver'
      discountType = 'Fixed', // 'Fixed' | 'Percentage'
      amount = 0,
      reason = '',
      category = 'Manual Concession'
    } = body || {};

    const requiredPerm = itemType === 'FineWaiver' ? 'fineWaive' : itemType === 'Fine' ? 'invoice' : 'discount';
    const auth = await authorizeFeesRequest(req, requiredPerm);
    if (auth.error) return auth.error;

    await connectDB();

    if (!invoiceId || !reason.trim()) {
      return NextResponse.json({ success: false, message: 'Invoice ID and reason are required.' }, { status: 400 });
    }

    const inv = await FeesInvoice.findById(invoiceId);
    if (!inv) {
      return NextResponse.json({ success: false, message: 'Invoice not found.' }, { status: 404 });
    }
    if (inv.status === 'Cancelled') {
      return NextResponse.json({ success: false, message: 'Cannot adjust a cancelled invoice.' }, { status: 400 });
    }

    const subtotal = roundMoney(inv.subtotal || inv.amount || 0);
    const currentDisc = roundMoney(inv.approvedDiscount ?? inv.waiver ?? 0);
    const currentFine = roundMoney(inv.applicableFine ?? inv.fine ?? 0);

    let adjustmentValue = roundMoney(amount);
    if (adjustmentValue <= 0) {
      return NextResponse.json({ success: false, message: 'Adjustment amount must be greater than 0.' }, { status: 400 });
    }

    if ((itemType === 'Discount' || itemType === 'Scholarship') && discountType === 'Percentage') {
      const pct = Math.min(100, Math.max(0, adjustmentValue));
      adjustmentValue = fromPaisa(Math.round((toPaisa(subtotal) * pct) / 100));
    }

    // Enforce max discount permission limit for Accountant
    const maxLimit = Number(auth.perms?.maxDiscountAmount ?? 10000);
    if ((itemType === 'Discount' || itemType === 'Scholarship' || itemType === 'FineWaiver') && adjustmentValue > maxLimit) {
      return NextResponse.json(
        {
          success: false,
          message: `Amount Rs. ${adjustmentValue.toLocaleString()} exceeds your role approval limit (Rs. ${maxLimit.toLocaleString()}). Request Super Admin or Finance Manager approval.`
        },
        { status: 403 }
      );
    }

    let nextDisc = currentDisc;
    let nextFine = currentFine;
    let ledgerType = 'DISCOUNT';
    let ledgerDebit = 0;
    let ledgerCredit = 0;

    if (itemType === 'Fine') {
      nextFine = fromPaisa(toPaisa(currentFine) + toPaisa(adjustmentValue));
      ledgerType = 'FINE';
      ledgerDebit = adjustmentValue;
    } else if (itemType === 'FineWaiver') {
      if (toPaisa(adjustmentValue) > toPaisa(currentFine)) {
        adjustmentValue = currentFine;
      }
      if (adjustmentValue <= 0) {
        return NextResponse.json({ success: false, message: 'No fine balance exists on this invoice to waive.' }, { status: 400 });
      }
      nextFine = fromPaisa(Math.max(0, toPaisa(currentFine) - toPaisa(adjustmentValue)));
      ledgerType = 'ADJUSTMENT';
      ledgerCredit = adjustmentValue;
    } else {
      // Discount or Scholarship
      const maxAllowedDisc = fromPaisa(Math.max(0, toPaisa(subtotal) - toPaisa(currentDisc)));
      if (toPaisa(adjustmentValue) > toPaisa(maxAllowedDisc)) {
        adjustmentValue = maxAllowedDisc;
      }
      nextDisc = fromPaisa(toPaisa(currentDisc) + toPaisa(adjustmentValue));
      ledgerType = itemType === 'Scholarship' ? 'SCHOLARSHIP' : 'DISCOUNT';
      ledgerCredit = adjustmentValue;
    }

    const updatedTotals = computeInvoiceTotals({
      subtotal,
      approvedDiscount: nextDisc,
      applicableFine: nextFine,
      allocatedPaid: inv.allocatedPaid ?? inv.paid ?? 0,
      creditApplied: inv.creditApplied || 0,
      dueDate: inv.dueDate,
      status: inv.status === 'Draft' ? 'Draft' : undefined
    });

    inv.subtotal = updatedTotals.subtotal;
    inv.amount = updatedTotals.amount;
    inv.approvedDiscount = updatedTotals.approvedDiscount;
    inv.waiver = updatedTotals.waiver;
    inv.applicableFine = updatedTotals.applicableFine;
    inv.fine = updatedTotals.fine;
    inv.netPayable = updatedTotals.netPayable;
    inv.balance = updatedTotals.balance;
    inv.outstandingBalance = updatedTotals.outstandingBalance;
    inv.status = updatedTotals.status;
    if (itemType === 'Discount' || itemType === 'Scholarship') {
      inv.discountReason = reason.trim();
    } else if (itemType === 'Fine') {
      inv.fineReason = reason.trim();
    }

    inv.adjustmentHistory = inv.adjustmentHistory || [];
    inv.adjustmentHistory.push({
      type: itemType.toUpperCase(),
      amount: adjustmentValue,
      reason: reason.trim(),
      performedBy: auth.user._id,
      performedByName: auth.user.fullName || auth.user.username,
      date: new Date()
    });
    await inv.save();

    let stuDoc = null;
    if (inv.studentId) {
      stuDoc = await Student.findById(inv.studentId).select('_id admissionNo').lean().catch(() => null);
    }
    if (!stuDoc && inv.admissionNo) {
      stuDoc = await Student.findOne({ admissionNo: inv.admissionNo }).select('_id admissionNo').lean().catch(() => null);
    }

    let discountRecord = null;
    if (stuDoc?._id) {
      discountRecord = await FeeDiscount.create({
        studentId: stuDoc._id,
        studentName: inv.student || 'Student',
        admissionNo: inv.admissionNo || stuDoc.admissionNo || '',
        className: inv.className || '',
        section: inv.section || '',
        invoiceId: inv._id,
        invoiceNo: inv.invoiceNo || inv.challanNo || '',
        itemType,
        discountType,
        percentageValue: discountType === 'Percentage' ? Number(amount) || 0 : 0,
        category,
        originalFee: subtotal,
        discountAmount: adjustmentValue,
        finalFee: updatedTotals.netPayable,
        reason: reason.trim(),
        status: 'Approved',
        createdBy: auth.user._id,
        createdByName: auth.user.fullName || auth.user.username,
        approvedBy: auth.user._id,
        approvedByName: auth.user.fullName || auth.user.username
      });
    }

    const entryNo = await generateNextSequenceCode('LED', 6);
    await StudentFeeLedger.create({
      entryNo,
      studentId: stuDoc?._id || null,
      admissionNo: inv.admissionNo || inv.student || 'N/A',
      studentName: inv.student || 'Student',
      sessionName: inv.sessionName || '',
      academicYear: inv.academicYear || String(new Date().getFullYear()),
      entryDate: new Date(),
      entryType: ledgerType,
      debit: ledgerDebit,
      credit: ledgerCredit,
      runningBalance: 0,
      description: `${itemType} (${reason.trim()}) applied to ${inv.invoiceNo || inv.challanNo || 'Invoice'}`,
      relatedInvoiceId: inv._id,
      relatedInvoiceNo: inv.invoiceNo || inv.challanNo || '',
      performedBy: auth.user._id,
      performedByName: auth.user.fullName || auth.user.username,
      sourceKey: `ADJ::${inv._id}::${inv.adjustmentHistory.length}`
    });

    await logFinancialAudit({
      action: `INVOICE_${itemType.toUpperCase()}`,
      module: 'FEES',
      user: auth.user,
      studentId: stuDoc?._id || null,
      referenceId: inv.invoiceNo || inv._id.toString(),
      amount: adjustmentValue,
      previousValues: { discount: currentDisc, fine: currentFine },
      newValues: { discount: nextDisc, fine: nextFine, netPayable: updatedTotals.netPayable, balance: updatedTotals.balance },
      notes: `${itemType} of Rs. ${adjustmentValue.toLocaleString()} applied to invoice ${inv.invoiceNo || inv.challanNo}. Reason: ${reason.trim()}`
    });

    return NextResponse.json({
      success: true,
      data: { invoice: inv, adjustment: discountRecord },
      message: `${itemType} of Rs. ${adjustmentValue.toLocaleString()} applied successfully.`
    });
  } catch (error) {
    console.error('API /fees/adjustments POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Adjustment failed' }, { status: 500 });
  }
}
