import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { StudentFeeAssignment, FeeStructure } from '@/lib/models';
import {
  authorizeFeesRequest,
  logFinancialAudit,
  parseFlexibleDate,
  sumMoney,
  roundMoney,
  toPaisa,
  fromPaisa
} from '@/lib/feesEngine';

export async function PUT(req, { params }) {
  try {
    const auth = await authorizeFeesRequest(req, 'assign');
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const body = await req.json();

    const existing = await StudentFeeAssignment.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Student fee assignment not found.' }, { status: 404 });
    }

    const prevStructureName = existing.feeStructureName;
    const prevNetAmount = existing.netPayablePerCycle;

    if (body.feeStructureId && String(body.feeStructureId) !== String(existing.feeStructureId)) {
      const nextStruct = await FeeStructure.findById(body.feeStructureId).lean();
      if (!nextStruct) {
        return NextResponse.json({ success: false, message: 'New Fee Structure not found.' }, { status: 404 });
      }
      existing.feeStructureId = nextStruct._id;
      existing.feeStructureName = nextStruct.name;
      existing.billingFrequency = nextStruct.billingFrequency || existing.billingFrequency;
      existing.feeItems = (nextStruct.items || []).map(i => ({ ...i }));
    }

    if (Array.isArray(body.feeItems) && body.feeItems.length > 0) {
      existing.feeItems = body.feeItems.map(i => ({
        feeTypeId: i.feeTypeId || null,
        head: String(i.head || 'Fee').trim(),
        amount: roundMoney(i.amount),
        billingFrequency: i.billingFrequency || existing.billingFrequency,
        isRecurring: i.isRecurring !== false
      }));
    }

    if (body.effectiveStartDate) existing.effectiveStartDate = parseFlexibleDate(body.effectiveStartDate);
    if (body.concessionType !== undefined) existing.concessionType = body.concessionType;
    if (body.concessionValue !== undefined) existing.concessionValue = Math.max(0, Number(body.concessionValue) || 0);
    if (body.concessionReason !== undefined) existing.concessionReason = String(body.concessionReason || '').trim();
    if (body.specialFeeOverride !== undefined) {
      existing.specialFeeOverride = body.specialFeeOverride === '' || body.specialFeeOverride === null
        ? null
        : roundMoney(body.specialFeeOverride);
    }
    if (body.status && ['Active', 'Paused', 'Completed', 'Replaced'].includes(body.status)) {
      existing.status = body.status;
    }

    const baseTotal = existing.specialFeeOverride !== null && existing.specialFeeOverride >= 0
      ? roundMoney(existing.specialFeeOverride)
      : sumMoney((existing.feeItems || []).map(i => i.amount));

    let approvedDiscount = 0;
    const valNum = Math.max(0, Number(existing.concessionValue) || 0);
    if (existing.concessionType === 'Percentage' && valNum > 0) {
      approvedDiscount = fromPaisa(Math.round((toPaisa(baseTotal) * Math.min(100, valNum)) / 100));
    } else if (['Fixed', 'Scholarship', 'Sibling'].includes(existing.concessionType) && valNum > 0) {
      approvedDiscount = fromPaisa(Math.min(toPaisa(baseTotal), toPaisa(valNum)));
    }

    existing.baseTotal = baseTotal;
    existing.approvedDiscount = approvedDiscount;
    existing.netPayablePerCycle = fromPaisa(Math.max(0, toPaisa(baseTotal) - toPaisa(approvedDiscount)));

    existing.history = existing.history || [];
    existing.history.push({
      action: body.status === 'Paused' ? 'PAUSED' : 'UPDATED',
      previousStructureName: prevStructureName,
      newStructureName: existing.feeStructureName,
      previousNetAmount: prevNetAmount,
      newNetAmount: existing.netPayablePerCycle,
      reason: body.changeReason || existing.concessionReason || 'Updated future assignment configuration',
      performedByName: auth.user.fullName || auth.user.username,
      date: new Date()
    });

    await existing.save();

    await logFinancialAudit({
      action: 'STUDENT_FEE_ASSIGNMENT_UPDATE',
      module: 'FEES',
      user: auth.user,
      studentId: existing.studentId,
      referenceId: id,
      amount: existing.netPayablePerCycle,
      previousValues: { feeStructureName: prevStructureName, netPayablePerCycle: prevNetAmount },
      newValues: { feeStructureName: existing.feeStructureName, netPayablePerCycle: existing.netPayablePerCycle },
      notes: `Updated fee assignment for ${existing.studentName} (${existing.admissionNo}). Previously issued invoices remain unchanged.`
    });

    return NextResponse.json({
      success: true,
      data: existing,
      message: 'Future fee assignment updated safely without modifying historical invoices.'
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
