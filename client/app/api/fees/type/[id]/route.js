import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeesType, FeesInvoice, FeeStructure } from '@/lib/models';
import { authorizeFeesRequest, logFinancialAudit } from '@/lib/feesEngine';

export async function PUT(req, { params }) {
  try {
    const auth = await authorizeFeesRequest(req, 'configure');
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const body = await req.json();

    const existing = await FeesType.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Fee type not found.' }, { status: 404 });
    }

    const updateData = {};
    if (body.name !== undefined) {
      const cleanName = String(body.name || '').trim();
      if (!cleanName) return NextResponse.json({ success: false, message: 'Fee type name is required.' }, { status: 400 });
      const dupName = await FeesType.findOne({
        _id: { $ne: id },
        name: { $regex: `^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }
      }).lean();
      if (dupName) {
        return NextResponse.json({ success: false, message: `Fee Type "${cleanName}" already exists.` }, { status: 409 });
      }
      updateData.name = cleanName;
    }

    if (body.code !== undefined) {
      const cleanCode = String(body.code || '').trim().toUpperCase();
      if (cleanCode) {
        const dupCode = await FeesType.findOne({ _id: { $ne: id }, code: cleanCode }).lean();
        if (dupCode) {
          return NextResponse.json({ success: false, message: `Fee Type code "${cleanCode}" already exists.` }, { status: 409 });
        }
        updateData.code = cleanCode;
      }
    }

    if (body.feesGroup !== undefined) updateData.feesGroup = body.feesGroup;
    if (body.billingFrequency !== undefined) updateData.billingFrequency = body.billingFrequency;
    if (body.isRecurring !== undefined) {
      updateData.isRecurring = (updateData.billingFrequency || existing.billingFrequency) === 'One Time'
        ? false
        : Boolean(body.isRecurring);
    }
    if (body.defaultAmount !== undefined) updateData.defaultAmount = Math.max(0, Number(body.defaultAmount) || 0);
    if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);
    if (body.description !== undefined) updateData.description = String(body.description || '').trim();

    const updated = await FeesType.findByIdAndUpdate(id, updateData, { new: true }).populate('feesGroup').lean();

    await logFinancialAudit({
      action: 'FEE_TYPE_UPDATE',
      module: 'FEES',
      user: auth.user,
      referenceId: id,
      previousValues: { name: existing.name, code: existing.code, isActive: existing.isActive },
      newValues: updateData,
      notes: `Updated Fee Type ${updated.name} (historical invoices preserved unchanged)`
    });

    return NextResponse.json({ success: true, data: updated, message: 'Fee type updated successfully.' });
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
    const ft = await FeesType.findById(id).lean();
    if (!ft) {
      return NextResponse.json({ success: false, message: 'Fee type not found.' }, { status: 404 });
    }

    const escapedName = String(ft.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const [invRefCount, structRefCount] = await Promise.all([
      FeesInvoice.countDocuments({
        $or: [
          { 'feeItems.feeTypeId': id },
          ...(escapedName
            ? [
                { feeType: { $regex: `^${escapedName}$`, $options: 'i' } },
                { 'feeItems.head': { $regex: `^${escapedName}$`, $options: 'i' } }
              ]
            : [])
        ]
      }),
      FeeStructure.countDocuments({ 'items.feeTypeId': id })
    ]);

    if (invRefCount > 0 || structRefCount > 0) {
      return NextResponse.json(
        {
          success: false,
          referencedInInvoices: invRefCount,
          referencedInStructures: structRefCount,
          message: `Cannot delete "${ft.name}" because it is referenced by ${invRefCount} invoice(s) and ${structRefCount} fee structure(s). Use Deactivate instead so historical financial descriptions remain intact.`
        },
        { status: 409 }
      );
    }

    await FeesType.findByIdAndDelete(id);
    await logFinancialAudit({
      action: 'FEE_TYPE_DELETE',
      module: 'FEES',
      user: auth.user,
      referenceId: id,
      notes: `Deleted unused Fee Type ${ft.name}`
    });

    return NextResponse.json({ success: true, data: {}, message: 'Fee type deleted successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
