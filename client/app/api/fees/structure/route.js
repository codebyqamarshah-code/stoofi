import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeeStructure, StudentFeeAssignment } from '@/lib/models';
import {
  authorizeFeesRequest,
  ensureFeesSystemBootstrapped,
  logFinancialAudit,
  slugCode,
  sumMoney,
  roundMoney,
  parseFlexibleDate
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim();
    const programName = searchParams.get('programName') || '';
    const sessionName = searchParams.get('sessionName') || '';
    const status = searchParams.get('status') || 'ALL';

    const query = {};
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { programName: { $regex: search, $options: 'i' } },
        { sessionName: { $regex: search, $options: 'i' } }
      ];
    }
    if (programName && programName !== 'ALL') {
      query.programName = { $regex: `^${programName.trim()}$`, $options: 'i' };
    }
    if (sessionName && sessionName !== 'ALL') {
      query.sessionName = { $regex: sessionName.trim(), $options: 'i' };
    }
    if (status === 'ACTIVE') query.isActive = true;
    if (status === 'INACTIVE') query.isActive = false;

    const [structures, assignmentCounts] = await Promise.all([
      FeeStructure.find(query)
        .populate('feeGroupId', 'name code')
        .populate('programId', 'name code defaultDuration')
        .populate('sessionId', 'name year')
        .sort({ isActive: -1, createdAt: -1 })
        .lean(),
      StudentFeeAssignment.aggregate([
        { $match: { status: 'Active' } },
        { $group: { _id: '$feeStructureId', count: { $sum: 1 } } }
      ])
    ]);

    const countMap = new Map(assignmentCounts.map(a => [String(a._id || ''), a.count]));
    const data = structures.map(st => ({
      ...st,
      assignedStudentsCount: countMap.get(String(st._id)) || 0
    }));

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('API /fees/structure GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to load fee structures' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'configure');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();

    const name = String(body.name || '').trim();
    const programName = String(body.programName || '').trim();
    if (!name || !programName) {
      return NextResponse.json({ success: false, message: 'Fee Structure Name and Program are required.' }, { status: 400 });
    }

    const items = Array.isArray(body.items)
      ? body.items
          .filter(i => i && String(i.head || '').trim() && Number(i.amount) >= 0)
          .map(i => ({
            feeTypeId: i.feeTypeId || null,
            head: String(i.head).trim(),
            amount: roundMoney(i.amount),
            billingFrequency: i.billingFrequency || body.billingFrequency || 'Monthly',
            isRecurring: (i.billingFrequency || body.billingFrequency) === 'One Time' ? false : i.isRecurring !== false
          }))
      : [];

    if (items.length === 0) {
      return NextResponse.json({ success: false, message: 'At least one Fee Type item is required.' }, { status: 400 });
    }

    const totalAmount = sumMoney(items.map(i => i.amount));
    const recurringTotal = sumMoney(items.filter(i => i.isRecurring).map(i => i.amount));
    const oneTimeTotal = sumMoney(items.filter(i => !i.isRecurring).map(i => i.amount));

    const code = String(body.code || `FS-${slugCode(programName, 'PROG')}-${Date.now().toString().slice(-4)}`)
      .trim()
      .toUpperCase();

    const dupCode = await FeeStructure.findOne({ code }).lean();
    if (dupCode) {
      return NextResponse.json({ success: false, message: `Fee Structure code "${code}" already exists.` }, { status: 409 });
    }

    const created = await FeeStructure.create({
      name,
      code,
      programId: body.programId || null,
      programName,
      offeringId: body.offeringId || null,
      sessionId: body.sessionId || null,
      sessionName: String(body.sessionName || '').trim(),
      academicYear: String(body.academicYear || new Date().getFullYear()).trim(),
      semesterOrYear: String(body.semesterOrYear || '').trim(),
      feeGroupId: body.feeGroupId || null,
      items,
      totalAmount,
      recurringTotal,
      oneTimeTotal,
      billingFrequency: body.billingFrequency || 'Monthly',
      billingStartDate: body.billingStartDate ? parseFlexibleDate(body.billingStartDate) : null,
      billingEndDate: body.billingEndDate ? parseFlexibleDate(body.billingEndDate) : null,
      dueDayOfMonth: Math.min(28, Math.max(1, parseInt(body.dueDayOfMonth || '10', 10))),
      defaultDueDate: body.defaultDueDate ? parseFlexibleDate(body.defaultDueDate) : null,
      lateFineConfig: {
        enabled: Boolean(body.lateFineConfig?.enabled),
        type: body.lateFineConfig?.type === 'PerDay' ? 'PerDay' : 'Fixed',
        amount: Math.max(0, roundMoney(body.lateFineConfig?.amount || 0)),
        maxFine: Math.max(0, roundMoney(body.lateFineConfig?.maxFine || 0)),
        graceDays: Math.max(0, parseInt(body.lateFineConfig?.graceDays || '0', 10))
      },
      description: String(body.description || '').trim(),
      isActive: body.isActive !== false,
      createdBy: auth.user._id,
      createdByName: auth.user.fullName || auth.user.username
    });

    await logFinancialAudit({
      action: 'FEE_STRUCTURE_CREATE',
      module: 'FEES',
      user: auth.user,
      referenceId: created._id.toString(),
      amount: totalAmount,
      notes: `Created Fee Structure "${name}" for ${programName} (${created.sessionName || created.academicYear})`
    });

    return NextResponse.json({
      success: true,
      data: created,
      message: 'Fee Structure created successfully.'
    }, { status: 201 });
  } catch (error) {
    console.error('API /fees/structure POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to create fee structure' }, { status: 500 });
  }
}
