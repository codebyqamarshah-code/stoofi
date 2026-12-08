import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeeStructure, StudentFeeAssignment } from '@/lib/models';
import { authorizeFeesRequest, logFinancialAudit, sumMoney, roundMoney, parseFlexibleDate } from '@/lib/feesEngine';

export async function PUT(req, { params }) {
  try {
    const auth = await authorizeFeesRequest(req, 'configure');
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const body = await req.json();

    const existing = await FeeStructure.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Fee Structure not found.' }, { status: 404 });
    }

    const updateData = {};
    if (body.name !== undefined) updateData.name = String(body.name || '').trim();
    if (body.programId !== undefined) updateData.programId = body.programId || null;
    if (body.programName !== undefined) updateData.programName = String(body.programName || '').trim();
    if (body.offeringId !== undefined) updateData.offeringId = body.offeringId || null;
    if (body.sessionId !== undefined) updateData.sessionId = body.sessionId || null;
    if (body.sessionName !== undefined) updateData.sessionName = String(body.sessionName || '').trim();
    if (body.academicYear !== undefined) updateData.academicYear = String(body.academicYear || '').trim();
    if (body.semesterOrYear !== undefined) updateData.semesterOrYear = String(body.semesterOrYear || '').trim();
    if (body.feeGroupId !== undefined) updateData.feeGroupId = body.feeGroupId || null;
    if (body.billingFrequency !== undefined) updateData.billingFrequency = body.billingFrequency;
    if (body.billingStartDate !== undefined) updateData.billingStartDate = body.billingStartDate ? parseFlexibleDate(body.billingStartDate) : null;
    if (body.billingEndDate !== undefined) updateData.billingEndDate = body.billingEndDate ? parseFlexibleDate(body.billingEndDate) : null;
    if (body.dueDayOfMonth !== undefined) updateData.dueDayOfMonth = Math.min(28, Math.max(1, parseInt(body.dueDayOfMonth || '10', 10)));
    if (body.description !== undefined) updateData.description = String(body.description || '').trim();
    if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);

    if (body.lateFineConfig !== undefined) {
      updateData.lateFineConfig = {
        enabled: Boolean(body.lateFineConfig?.enabled),
        type: body.lateFineConfig?.type === 'PerDay' ? 'PerDay' : 'Fixed',
        amount: Math.max(0, roundMoney(body.lateFineConfig?.amount || 0)),
        maxFine: Math.max(0, roundMoney(body.lateFineConfig?.maxFine || 0)),
        graceDays: Math.max(0, parseInt(body.lateFineConfig?.graceDays || '0', 10))
      };
    }

    if (Array.isArray(body.items) && body.items.length > 0) {
      const items = body.items
        .filter(i => i && String(i.head || '').trim() && Number(i.amount) >= 0)
        .map(i => ({
          feeTypeId: i.feeTypeId || null,
          head: String(i.head).trim(),
          amount: roundMoney(i.amount),
          billingFrequency: i.billingFrequency || updateData.billingFrequency || existing.billingFrequency || 'Monthly',
          isRecurring: (i.billingFrequency || updateData.billingFrequency || existing.billingFrequency) === 'One Time' ? false : i.isRecurring !== false
        }));
      updateData.items = items;
      updateData.totalAmount = sumMoney(items.map(i => i.amount));
      updateData.recurringTotal = sumMoney(items.filter(i => i.isRecurring).map(i => i.amount));
      updateData.oneTimeTotal = sumMoney(items.filter(i => !i.isRecurring).map(i => i.amount));
    }

    const updated = await FeeStructure.findByIdAndUpdate(id, updateData, { new: true }).lean();

    await logFinancialAudit({
      action: 'FEE_STRUCTURE_UPDATE',
      module: 'FEES',
      user: auth.user,
      referenceId: id,
      amount: updated.totalAmount,
      previousValues: { totalAmount: existing.totalAmount, isActive: existing.isActive },
      newValues: { totalAmount: updated.totalAmount, isActive: updated.isActive },
      notes: `Updated Fee Structure "${updated.name}". Historical issued invoices remain preserved.`
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: 'Fee Structure updated successfully (previously issued invoices remain untouched).'
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  try {
    const auth = await authorizeFeesRequest(req, 'configure');
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;

    const usedCount = await StudentFeeAssignment.countDocuments({ feeStructureId: id });
    if (usedCount > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete Fee Structure assigned to ${usedCount} student(s). Deactivate it instead.`
        },
        { status: 409 }
      );
    }

    const deleted = await FeeStructure.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Fee Structure not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: {}, message: 'Fee Structure deleted successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
