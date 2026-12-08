import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeesGroup, FeesType, FeeStructure } from '@/lib/models';
import { authorizeFeesRequest, logFinancialAudit } from '@/lib/feesEngine';

export async function PUT(req, { params }) {
  try {
    const auth = await authorizeFeesRequest(req, 'configure');
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    const body = await req.json();

    const existing = await FeesGroup.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Fee group not found.' }, { status: 404 });
    }

    const updateData = {};
    if (body.name !== undefined) {
      const cleanName = String(body.name || '').trim();
      if (!cleanName) return NextResponse.json({ success: false, message: 'Group name cannot be empty.' }, { status: 400 });
      const dupName = await FeesGroup.findOne({
        _id: { $ne: id },
        name: { $regex: `^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }
      }).lean();
      if (dupName) {
        return NextResponse.json({ success: false, message: `Fee group "${cleanName}" already exists.` }, { status: 409 });
      }
      updateData.name = cleanName;
    }

    if (body.code !== undefined) {
      const cleanCode = String(body.code || '').trim().toUpperCase();
      if (cleanCode) {
        const dupCode = await FeesGroup.findOne({ _id: { $ne: id }, code: cleanCode }).lean();
        if (dupCode) {
          return NextResponse.json({ success: false, message: `Fee group code "${cleanCode}" already exists.` }, { status: 409 });
        }
        updateData.code = cleanCode;
      }
    }

    if (body.description !== undefined) updateData.description = String(body.description || '').trim();
    if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);
    if (body.sortOrder !== undefined) updateData.sortOrder = Number(body.sortOrder) || 0;

    const updated = await FeesGroup.findByIdAndUpdate(id, updateData, { new: true });

    if (Array.isArray(body.feeTypeIds) && body.feeTypeIds.length > 0) {
      await FeesType.updateMany(
        { _id: { $in: body.feeTypeIds } },
        { $set: { feesGroup: updated._id } }
      );
    }

    await logFinancialAudit({
      action: 'FEE_GROUP_UPDATE',
      module: 'FEES',
      user: auth.user,
      referenceId: id,
      previousValues: { name: existing.name, code: existing.code, isActive: existing.isActive },
      newValues: updateData,
      notes: `Updated Fee Group ${updated.name}`
    });

    return NextResponse.json({ success: true, data: updated, message: 'Fee group updated successfully.' });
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

    const [linkedTypesCount, linkedStructuresCount] = await Promise.all([
      FeesType.countDocuments({ feesGroup: id }),
      FeeStructure.countDocuments({ feeGroupId: id })
    ]);

    if (linkedTypesCount > 0 || linkedStructuresCount > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete Fee Group because it is referenced by ${linkedTypesCount} Fee Type(s) and ${linkedStructuresCount} Fee Structure(s). Deactivate it instead.`
        },
        { status: 409 }
      );
    }

    const deleted = await FeesGroup.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Fee group not found.' }, { status: 404 });
    }

    await logFinancialAudit({
      action: 'FEE_GROUP_DELETE',
      module: 'FEES',
      user: auth.user,
      referenceId: id,
      notes: `Deleted unused Fee Group ${deleted.name}`
    });

    return NextResponse.json({ success: true, data: {}, message: 'Fee group deleted successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
