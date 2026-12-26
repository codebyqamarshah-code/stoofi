import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { ProgramOffering, Program, Affiliation, Campus, AcademicSession, Batch, StudentEnrollment } from '@/lib/models';
import { ACTIVE_AFFILIATION_STATUSES, PROGRAM_DURATION_OPTIONS, normalizeProgramDuration } from '@/lib/academicUtils';
import { authenticateRequest } from '@/lib/authGuard';
import { syncOfferingSessionToStudents } from '@/lib/liveSession.service';

const sanitizeFeePlan = (rawPlan, existingPlan = {}) => {
  const plan = rawPlan && typeof rawPlan === 'object' ? rawPlan : {};
  const prev = existingPlan && typeof existingPlan === 'object' ? existingPlan : {};
  const toNonNeg = (val, fallback = 0) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const admissionFee = toNonNeg(plan.admissionFee, toNonNeg(prev.admissionFee, 0));
  const tuitionFeePerTerm = toNonNeg(plan.tuitionFeePerTerm, toNonNeg(prev.tuitionFeePerTerm, 0));
  const registrationFee = toNonNeg(plan.registrationFee, toNonNeg(prev.registrationFee, 0));
  const labPracticalFee = toNonNeg(plan.labPracticalFee, toNonNeg(prev.labPracticalFee, 0));
  const examFee = toNonNeg(plan.examFee, toNonNeg(prev.examFee, 0));
  const libraryFee = toNonNeg(plan.libraryFee, toNonNeg(prev.libraryFee, 0));
  const customFees = Array.isArray(plan.customFees)
    ? plan.customFees
        .filter((f) => f && String(f.name || '').trim())
        .map((f) => ({
          name: String(f.name).trim(),
          amount: toNonNeg(f.amount, 0)
        }))
    : (Array.isArray(prev.customFees) ? prev.customFees : []);
  const customTotal = customFees.reduce((sum, f) => sum + toNonNeg(f.amount, 0), 0);
  const totalEstimate =
    admissionFee + tuitionFeePerTerm + registrationFee + labPracticalFee + examFee + libraryFee + customTotal;

  return {
    admissionFee,
    tuitionFeePerTerm,
    registrationFee,
    labPracticalFee,
    examFee,
    libraryFee,
    customFees,
    totalEstimate,
    installmentsAllowed: plan.installmentsAllowed !== undefined ? Boolean(plan.installmentsAllowed) : prev.installmentsAllowed !== false,
    installmentsCount: Math.max(1, parseInt(plan.installmentsCount ?? prev.installmentsCount, 10) || 2)
  };
};

export async function GET(req, { params }) {
  try {
    const { error: authError } = await authenticateRequest(req);
    if (authError) return authError;

    await connectDB();
    const { id } = await params;
    const offering = await ProgramOffering.findById(id)
      .populate('programId')
      .populate('categoryId')
      .populate('campusId')
      .populate('affiliationId')
      .populate('sessionId')
      .lean();

    if (!offering) return NextResponse.json({ success: false, message: 'Offering not found.' }, { status: 404 });

    const batches = await Batch.find({ offeringId: offering._id, status: 'Active' }).lean();

    return NextResponse.json({ success: true, data: { ...offering, batches } });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req, { params }) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid offering ID.' }, { status: 400 });
    }

    const existing = await ProgramOffering.findById(id).lean();
    if (!existing) return NextResponse.json({ success: false, message: 'Offering not found.' }, { status: 404 });

    const body = await req.json();
    const updates = { ...body };
    const requestedDuration = body.duration !== undefined ? normalizeProgramDuration(body.duration) : '';

    if (body.duration !== undefined && body.duration !== '' && !PROGRAM_DURATION_OPTIONS.includes(requestedDuration)) {
      return NextResponse.json({
        success: false,
        message: `Program duration must be one of: ${PROGRAM_DURATION_OPTIONS.join(', ')}.`
      }, { status: 400 });
    }

    if (body.feePlan) {
      updates.feePlan = sanitizeFeePlan(body.feePlan, existing.feePlan);
    }

    if (updates.programId) {
      const prog = await Program.findById(updates.programId);
      if (!prog) return NextResponse.json({ success: false, message: 'Selected program does not exist.' }, { status: 404 });
      updates.programName = prog.name;
      updates.programCode = prog.code;
      updates.categoryId = prog.category;
      updates.categoryName = prog.categoryName;
      updates.duration = requestedDuration || existing.duration || normalizeProgramDuration(prog.defaultDuration);
      updates.academicPattern = prog.academicPattern;
      updates.stageType = prog.stageType;
      updates.totalStages = prog.totalStages;
    } else if (requestedDuration) {
      updates.duration = requestedDuration;
    }

    if (updates.campusId) {
      const camp = await Campus.findById(updates.campusId);
      if (camp) updates.campusName = camp.name;
    }

    if (updates.affiliationId) {
      const aff = await Affiliation.findById(updates.affiliationId);
      if (!aff) return NextResponse.json({ success: false, message: 'Selected affiliation does not exist.' }, { status: 404 });
      if (!ACTIVE_AFFILIATION_STATUSES.includes(aff.authorizationStatus)) {
        return NextResponse.json(
          { success: false, message: `Cannot assign affiliation "${aff.name}": must be Approved or Affiliated (Status: ${aff.authorizationStatus}).` },
          { status: 400 }
        );
      }
      updates.affiliationName = aff.name;
    }

    let resolvedSess = null;
    if (updates.sessionId && mongoose.Types.ObjectId.isValid(String(updates.sessionId))) {
      resolvedSess = await AcademicSession.findById(updates.sessionId);
      if (resolvedSess) {
        updates.sessionName = resolvedSess.name;
        updates.sessionYear = resolvedSess.year;
      }
    } else if (updates.sessionId === '') {
      delete updates.sessionId;
    }

    const nextStart = updates.sessionStartDate !== undefined
      ? String(updates.sessionStartDate || '').trim()
      : (resolvedSess?.startDate || existing.sessionStartDate || '');
    const nextEnd = updates.sessionEndDate !== undefined
      ? String(updates.sessionEndDate || '').trim()
      : (resolvedSess?.endDate || existing.sessionEndDate || '');

    if (nextStart && nextEnd && nextStart > nextEnd) {
      return NextResponse.json({ success: false, message: 'Session Start date must be before Session End date.' }, { status: 400 });
    }

    updates.sessionStartDate = nextStart;
    updates.sessionEndDate = nextEnd;

    const finalDuration = updates.duration || existing.duration || '';
    const startYearMatch = nextStart.match(/(?:19|20)\d{2}/)?.[0];
    const endYearMatch = nextEnd.match(/(?:19|20)\d{2}/)?.[0];
    if (startYearMatch && !updates.sessionYear) {
      updates.sessionYear = parseInt(startYearMatch, 10);
    }
    if (!updates.sessionName && !resolvedSess && startYearMatch && endYearMatch) {
      updates.sessionName = startYearMatch === endYearMatch ? startYearMatch : `${startYearMatch} - ${endYearMatch}`;
    }

    const nextProgName = updates.programName || existing.programName;
    const nextLabelPart = finalDuration || updates.sessionName || existing.sessionName;
    const nextAffName = updates.affiliationName || existing.affiliationName;
    updates.title = `${nextProgName} — ${nextLabelPart} (${nextAffName})`;

    const offering = await ProgramOffering.findByIdAndUpdate(id, updates, { new: true });
    if (!offering) return NextResponse.json({ success: false, message: 'Offering not found.' }, { status: 404 });

    await syncOfferingSessionToStudents(offering);
    return NextResponse.json({ success: true, data: offering });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 400 });
  }
}

export async function DELETE(req, { params }) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      requireCanDelete: true,
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const { id } = await params;
    const enrolled = await StudentEnrollment.countDocuments({ offeringId: id });
    if (enrolled > 0) {
      return NextResponse.json({ success: false, message: `Cannot delete offering: ${enrolled} students are already enrolled.` }, { status: 400 });
    }
    await ProgramOffering.findByIdAndDelete(id);
    await Batch.deleteMany({ offeringId: id });
    return NextResponse.json({ success: true, message: 'Offering deleted successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
