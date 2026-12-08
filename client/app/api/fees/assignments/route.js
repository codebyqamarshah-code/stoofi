import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  StudentFeeAssignment,
  FeeStructure,
  Student,
  StudentEnrollment
} from '@/lib/models';
import {
  authorizeFeesRequest,
  ensureFeesSystemBootstrapped,
  logFinancialAudit,
  parseFlexibleDate,
  sumMoney,
  roundMoney,
  toPaisa,
  fromPaisa
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

function calculateAssignmentAmounts({ items = [], concessionType = 'None', concessionValue = 0, specialFeeOverride = null }) {
  const baseTotal = specialFeeOverride !== null && specialFeeOverride !== '' && Number(specialFeeOverride) >= 0
    ? roundMoney(specialFeeOverride)
    : sumMoney(items.map(i => i.amount));

  let approvedDiscount = 0;
  const valNum = Math.max(0, Number(concessionValue) || 0);
  if (concessionType === 'Percentage' && valNum > 0) {
    approvedDiscount = fromPaisa(Math.round((toPaisa(baseTotal) * Math.min(100, valNum)) / 100));
  } else if (['Fixed', 'Scholarship', 'Sibling'].includes(concessionType) && valNum > 0) {
    approvedDiscount = fromPaisa(Math.min(toPaisa(baseTotal), toPaisa(valNum)));
  }

  const netPayablePerCycle = fromPaisa(Math.max(0, toPaisa(baseTotal) - toPaisa(approvedDiscount)));
  return { baseTotal, approvedDiscount, netPayablePerCycle };
}

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view', { allowSelfStudentRead: true });
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim();
    const programName = searchParams.get('programName') || '';
    const sessionName = searchParams.get('sessionName') || '';
    const status = searchParams.get('status') || 'ALL';
    const studentId = searchParams.get('studentId') || '';

    const query = {};
    if (auth.isSelfStudentOnly) {
      if (auth.user.referenceId) query.studentId = auth.user.referenceId;
      else return NextResponse.json({ success: true, data: [] });
    } else {
      if (studentId) query.studentId = studentId;
      if (programName && programName !== 'ALL') {
        query.programName = { $regex: `^${programName.trim()}$`, $options: 'i' };
      }
      if (sessionName && sessionName !== 'ALL') {
        query.sessionName = { $regex: sessionName.trim(), $options: 'i' };
      }
      if (status && status !== 'ALL') {
        query.status = status;
      }
      if (search) {
        query.$or = [
          { studentName: { $regex: search, $options: 'i' } },
          { admissionNo: { $regex: search, $options: 'i' } },
          { programName: { $regex: search, $options: 'i' } },
          { feeStructureName: { $regex: search, $options: 'i' } }
        ];
      }
    }

    const assignments = await StudentFeeAssignment.find(query)
      .populate('feeStructureId', 'name code billingFrequency totalAmount')
      .sort({ status: 1, createdAt: -1 })
      .lean();

    return NextResponse.json({ success: true, data: assignments });
  } catch (error) {
    console.error('API /fees/assignments GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to load assignments' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'assign');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();

    const {
      studentId,
      studentIds = [],
      feeStructureId,
      semesterLabel = '',
      effectiveStartDate,
      customItems = null,
      concessionType = 'None',
      concessionValue = 0,
      specialFeeOverride = null,
      concessionReason = '',
      replaceExisting = false
    } = body;

    if (!feeStructureId) {
      return NextResponse.json({ success: false, message: 'Fee Structure is required.' }, { status: 400 });
    }

    const structure = await FeeStructure.findById(feeStructureId).lean();
    if (!structure) {
      return NextResponse.json({ success: false, message: 'Selected Fee Structure not found.' }, { status: 404 });
    }

    const targetIds = Array.isArray(studentIds) && studentIds.length > 0
      ? studentIds
      : (studentId ? [studentId] : []);

    if (targetIds.length === 0) {
      return NextResponse.json({ success: false, message: 'Select at least one student.' }, { status: 400 });
    }

    const createdAssignments = [];
    const skippedDuplicates = [];

    for (const sid of targetIds) {
      const student = await Student.findById(sid).select('-studentPhoto -photo').lean();
      if (!student) continue;

      const enrollment = await StudentEnrollment.findOne({ studentId: student._id, enrollmentStatus: 'Active' })
        .sort({ createdAt: -1 })
        .lean();

      const stuName = `${student.firstName || ''} ${student.lastName || ''}`.trim() || student.studentName || 'Student';
      const programName = enrollment?.programName || student.programName || student.className || structure.programName;
      const sessionName = enrollment?.sessionName || student.sessionName || structure.sessionName || student.academicYear || '';
      const academicYear = String(enrollment?.admissionYear || student.academicYear || structure.academicYear || new Date().getFullYear());
      const semKey = semesterLabel || structure.semesterOrYear || 'DEFAULT';
      const periodUniqueKey = `${student._id}::${programName}::${sessionName || academicYear}::${semKey}`.toLowerCase();

      const existingActive = await StudentFeeAssignment.findOne({
        $or: [
          { periodUniqueKey, status: 'Active' },
          { studentId: student._id, feeStructureId: structure._id, status: 'Active' }
        ]
      });

      if (existingActive) {
        if (!replaceExisting) {
          skippedDuplicates.push({ studentId: student._id, admissionNo: student.admissionNo, studentName: stuName });
          continue;
        }
        // Safely mark prior plan Replaced (historical invoices remain untouched!)
        existingActive.status = 'Replaced';
        existingActive.effectiveEndDate = new Date();
        existingActive.history = existingActive.history || [];
        existingActive.history.push({
          action: 'REPLACED',
          previousStructureName: existingActive.feeStructureName,
          newStructureName: structure.name,
          previousNetAmount: existingActive.netPayablePerCycle,
          newNetAmount: 0,
          reason: concessionReason || 'Upgraded fee assignment',
          performedByName: auth.user.fullName || 'Accountant'
        });
        await existingActive.save();
      }

      const finalItems = Array.isArray(customItems) && customItems.length > 0
        ? customItems.map(i => ({
            feeTypeId: i.feeTypeId || null,
            head: String(i.head || 'Fee').trim(),
            amount: roundMoney(i.amount),
            billingFrequency: i.billingFrequency || structure.billingFrequency,
            isRecurring: i.isRecurring !== false
          }))
        : (structure.items || []).map(i => ({
            feeTypeId: i.feeTypeId || null,
            head: i.head,
            amount: roundMoney(i.amount),
            billingFrequency: i.billingFrequency || structure.billingFrequency,
            isRecurring: i.isRecurring !== false
          }));

      const { baseTotal, approvedDiscount, netPayablePerCycle } = calculateAssignmentAmounts({
        items: finalItems,
        concessionType,
        concessionValue,
        specialFeeOverride
      });

      const created = await StudentFeeAssignment.create({
        studentId: student._id,
        admissionNo: student.admissionNo || '',
        studentName: stuName,
        enrollmentId: enrollment?._id || null,
        programId: structure.programId || null,
        programName,
        offeringId: enrollment?.offeringId || structure.offeringId || null,
        sessionId: structure.sessionId || null,
        sessionName,
        academicYear,
        semesterLabel: semesterLabel || structure.semesterOrYear || '',
        feeStructureId: structure._id,
        feeStructureName: structure.name,
        effectiveStartDate: parseFlexibleDate(effectiveStartDate, new Date()),
        billingFrequency: structure.billingFrequency || 'Monthly',
        feeItems: finalItems,
        baseTotal,
        concessionType,
        concessionValue: Math.max(0, Number(concessionValue) || 0),
        approvedDiscount,
        specialFeeOverride: specialFeeOverride !== null && specialFeeOverride !== '' ? roundMoney(specialFeeOverride) : null,
        netPayablePerCycle,
        concessionReason: String(concessionReason || '').trim(),
        periodUniqueKey: `${periodUniqueKey}::${Date.now()}`,
        status: 'Active',
        assignedBy: auth.user._id,
        assignedByName: auth.user.fullName || auth.user.username,
        history: [{
          action: 'ASSIGNED',
          previousStructureName: '',
          newStructureName: structure.name,
          previousNetAmount: 0,
          newNetAmount: netPayablePerCycle,
          reason: concessionReason || 'Initial Fee Structure Assignment',
          performedByName: auth.user.fullName || auth.user.username
        }]
      });

      createdAssignments.push(created);

      await logFinancialAudit({
        action: 'STUDENT_FEE_ASSIGNED',
        module: 'FEES',
        user: auth.user,
        studentId: student._id,
        referenceId: created._id.toString(),
        amount: netPayablePerCycle,
        notes: `Assigned "${structure.name}" to ${stuName} (${student.admissionNo}). Net cycle fee: Rs. ${netPayablePerCycle}`
      });
    }

    if (createdAssignments.length === 0 && skippedDuplicates.length > 0) {
      return NextResponse.json(
        {
          success: false,
          skippedDuplicates,
          message: `Duplicate assignment prevented: ${skippedDuplicates.length} student(s) already have an active fee assignment for this enrollment/period.`
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      data: createdAssignments,
      skippedDuplicates,
      message: `Assigned fee structure to ${createdAssignments.length} student(s)${skippedDuplicates.length ? ` (${skippedDuplicates.length} duplicate skipped)` : ''}.`
    }, { status: 201 });
  } catch (error) {
    console.error('API /fees/assignments POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to assign fee structure' }, { status: 500 });
  }
}
