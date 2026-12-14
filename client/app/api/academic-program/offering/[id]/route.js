import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { ProgramOffering, Program, Affiliation, Campus, AcademicSession, Batch, StudentEnrollment } from '@/lib/models';
<<<<<<< HEAD
import { ACTIVE_AFFILIATION_STATUSES, PROGRAM_DURATION_OPTIONS, normalizeProgramDuration } from '@/lib/academicUtils';
import { authenticateRequest } from '@/lib/authGuard';
import { syncOfferingSessionToStudents } from '@/lib/liveSession.service';
=======

const sanitizeFeePlan = (rawPlan) => {
  const plan = rawPlan && typeof rawPlan === 'object' ? rawPlan : {};
  const toNonNeg = (val, fallback = 0) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const admissionFee = toNonNeg(plan.admissionFee, 0);
  const tuitionFeePerTerm = toNonNeg(plan.tuitionFeePerTerm, 0);
  const registrationFee = toNonNeg(plan.registrationFee, 0);
  const labPracticalFee = toNonNeg(plan.labPracticalFee, 0);
  const examFee = toNonNeg(plan.examFee, 0);
  const libraryFee = toNonNeg(plan.libraryFee, 0);
  const customFees = Array.isArray(plan.customFees)
    ? plan.customFees
        .filter((f) => f && String(f.name || '').trim())
        .map((f) => ({
          name: String(f.name).trim(),
          amount: toNonNeg(f.amount, 0)
        }))
    : [];
  const customTotal = customFees.reduce((sum, f) => sum + f.amount, 0);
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
    installmentsAllowed: plan.installmentsAllowed !== false,
    installmentsCount: Math.max(1, parseInt(plan.installmentsCount, 10) || 2)
  };
};
>>>>>>> 0b7483f (programs , homework flow)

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
<<<<<<< HEAD
    const updates = { ...body };
    const requestedDuration = body.duration !== undefined ? normalizeProgramDuration(body.duration) : '';

    if (body.duration !== undefined && body.duration !== '' && !PROGRAM_DURATION_OPTIONS.includes(requestedDuration)) {
      return NextResponse.json({
        success: false,
        message: `Program duration must be one of: ${PROGRAM_DURATION_OPTIONS.join(', ')}.`
      }, { status: 400 });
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

=======
    const existing = await ProgramOffering.findById(id);
    if (!existing) return NextResponse.json({ success: false, message: 'Offering not found.' }, { status: 404 });

    const updateData = { ...body };
    if (body.feePlan) {
      updateData.feePlan = sanitizeFeePlan(body.feePlan);
    }

    const [prog, aff, camp, sess] = await Promise.all([
      body.programId ? Program.findById(body.programId) : Promise.resolve(null),
      body.affiliationId ? Affiliation.findById(body.affiliationId) : Promise.resolve(null),
      body.campusId ? Campus.findById(body.campusId) : Promise.resolve(null),
      body.sessionId ? AcademicSession.findById(body.sessionId) : Promise.resolve(null)
    ]);

    if (prog) {
      updateData.programName = prog.name;
      updateData.programCode = prog.code;
      updateData.categoryId = prog.category;
      updateData.categoryName = prog.categoryName;
      updateData.duration = prog.defaultDuration;
      updateData.academicPattern = prog.academicPattern;
      updateData.stageType = prog.stageType;
      updateData.totalStages = prog.totalStages;
    }
    if (aff) {
      updateData.affiliationName = aff.name;
    }
    if (camp) {
      updateData.campusName = camp.name;
    }
    if (sess) {
      updateData.sessionName = sess.name;
      updateData.sessionYear = sess.year;
    }

    const nextProgName = updateData.programName || existing.programName;
    const nextSessName = updateData.sessionName || existing.sessionName || updateData.sessionYear || existing.sessionYear;
    const nextAffName = updateData.affiliationName || existing.affiliationName;
    updateData.title = `${nextProgName} — ${nextSessName} (${nextAffName})`;

    const offering = await ProgramOffering.findByIdAndUpdate(id, updateData, { new: true });
>>>>>>> 0b7483f (programs , homework flow)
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
