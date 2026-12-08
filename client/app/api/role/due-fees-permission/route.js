import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Setting } from '@/lib/models';
import {
  authorizeFeesRequest,
  DEFAULT_FEES_ROLE_PERMISSIONS,
  logFinancialAudit
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view');
    if (auth.error) return auth.error;

    await connectDB();
    const [legacyDoc, mainSetting] = await Promise.all([
      Setting.findOne({ key: 'dueFeesPermissions' }).lean(),
      Setting.findOne({ feesRolePermissions: { $exists: true } }).select('feesRolePermissions').lean()
    ]);

    const matrix = {
      ...DEFAULT_FEES_ROLE_PERMISSIONS,
      ...(mainSetting?.feesRolePermissions || {})
    };

    return NextResponse.json({
      success: true,
      data: legacyDoc?.value || [],
      matrix
    });
  } catch (err) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'configure');
    if (auth.error) return auth.error;

    const role = String(auth.user?.role || '');
    if (!['Super Admin', 'Admin'].includes(role)) {
      return NextResponse.json(
        { success: false, message: 'Only Super Admin or Admin can modify Fees Role Permissions.' },
        { status: 403 }
      );
    }

    await connectDB();
    const body = await req.json();

    if (Array.isArray(body.permissions)) {
      await Setting.findOneAndUpdate(
        { key: 'dueFeesPermissions' },
        { key: 'dueFeesPermissions', value: body.permissions },
        { upsert: true, new: true }
      );
    }

    if (body.matrix && typeof body.matrix === 'object') {
      // Super Admin privileges cannot be locked out by UI toggles
      const cleanMatrix = {
        ...body.matrix,
        'Super Admin': DEFAULT_FEES_ROLE_PERMISSIONS['Super Admin']
      };
      const existingSetting = await Setting.findOne({ key: { $exists: false } });
      if (existingSetting) {
        existingSetting.feesRolePermissions = cleanMatrix;
        existingSetting.markModified && existingSetting.markModified('feesRolePermissions');
        await existingSetting.save();
      } else {
        await Setting.findOneAndUpdate(
          {},
          { $set: { feesRolePermissions: cleanMatrix } },
          { upsert: true, new: true }
        );
      }
    }

    await logFinancialAudit({
      action: 'FEES_ROLE_PERMISSIONS_UPDATED',
      module: 'FEES',
      user: auth.user,
      referenceId: 'RBAC-MATRIX',
      notes: `Updated Fees Management role permission matrix.`
    });

    return NextResponse.json({ success: true, message: 'Fees Role Permissions saved and enforced.' });
  } catch (err) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
