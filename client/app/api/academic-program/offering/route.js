import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { ProgramOffering, Program, Affiliation, Campus, AcademicSession, Batch } from '@/lib/models';
import { ensureAcademicHierarchySeeded } from '@/lib/academicSeed.service';
import { ACTIVE_AFFILIATION_STATUSES, PROGRAM_DURATION_OPTIONS, normalizeProgramDuration } from '@/lib/academicUtils';
import { authenticateRequest } from '@/lib/authGuard';

export async function GET(req) {
  try {
    const { error: authError } = await authenticateRequest(req);
    if (authError) return authError;

    await connectDB();
    await ensureAcademicHierarchySeeded();
    const { searchParams } = new URL(req.url);
    const query = {};

    const categoryId = searchParams.get('categoryId');
    const programId = searchParams.get('programId');
    const campusId = searchParams.get('campusId');
    const sessionYear = searchParams.get('sessionYear');
    const onlyActive = searchParams.get('onlyActive');

    if (categoryId) query.categoryId = categoryId;
    if (programId) query.programId = programId;
    if (campusId) query.campusId = campusId;
    if (sessionYear) query.sessionYear = parseInt(sessionYear, 10);
    
    if (onlyActive === 'true') {
      query.status = 'Approved';
      query.isActive = true;
    }

    const offerings = await ProgramOffering.find(query)
      .populate('programId')
      .populate('categoryId')
      .populate('campusId')
      .populate('affiliationId')
      .populate('sessionId')
      .sort({ sessionYear: -1, programName: 1 })
      .lean();

    return NextResponse.json({ success: true, data: offerings });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

const sanitizeFeePlan = (rawPlan) => {
  const plan = rawPlan && typeof rawPlan === 'object' ? rawPlan : {};
  const toNonNeg = (val, fallback = 0) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const admissionFee = toNonNeg(plan.admissionFee, 5000);
  const tuitionFeePerTerm = toNonNeg(plan.tuitionFeePerTerm, 25000);
  const registrationFee = toNonNeg(plan.registrationFee, 3000);
  const labPracticalFee = toNonNeg(plan.labPracticalFee, 2000);
  const examFee = toNonNeg(plan.examFee, 2000);
  const libraryFee = toNonNeg(plan.libraryFee, 1000);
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

export async function POST(req) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const body = await req.json();
    const { 
      programId, 
      campusId, 
      affiliationId, 
      sessionId, 
      duration,
      sessionStartDate,
      sessionEndDate,
      curriculumVersion, 
      seatCapacity, 
      admissionStartDate, 
      admissionEndDate, 
      feePlan, 
      documentRequirements, 
      dynamicFieldSchema,
      status 
    } = body;

    if (!programId || !affiliationId) {
      return NextResponse.json({ success: false, message: 'Program and Affiliation are required.' }, { status: 400 });
    }

    const normalizedDuration = duration !== undefined ? normalizeProgramDuration(duration) : '';
    if (duration !== undefined && duration !== '' && !PROGRAM_DURATION_OPTIONS.includes(normalizedDuration)) {
      return NextResponse.json({
        success: false,
        message: `Program duration must be one of: ${PROGRAM_DURATION_OPTIONS.join(', ')}.`
      }, { status: 400 });
    }

    const startStr = sessionStartDate ? String(sessionStartDate).trim() : '';
    const endStr = sessionEndDate ? String(sessionEndDate).trim() : '';
    if (startStr && endStr && startStr > endStr) {
      return NextResponse.json({ success: false, message: 'Session Start date must be before Session End date.' }, { status: 400 });
    }

    const hasValidSessionId = sessionId && /^[a-fA-F0-9]{24}$/.test(String(sessionId));
    const [prog, aff, camp, sess] = await Promise.all([
      Program.findById(programId),
      Affiliation.findById(affiliationId),
      campusId ? Campus.findById(campusId) : Campus.findOne(),
      hasValidSessionId ? AcademicSession.findById(sessionId) : Promise.resolve(null)
    ]);

    if (!prog) return NextResponse.json({ success: false, message: 'Selected program does not exist.' }, { status: 404 });
    if (!aff) return NextResponse.json({ success: false, message: 'Selected affiliation does not exist.' }, { status: 404 });

    if (!ACTIVE_AFFILIATION_STATUSES.includes(aff.authorizationStatus)) {
      return NextResponse.json({ 
        success: false, 
        message: `Cannot create offering: Affiliation "${aff.name}" must be Approved or Affiliated (Status: ${aff.authorizationStatus}).` 
      }, { status: 400 });
    }

<<<<<<< HEAD
    const resolvedStartDate = startStr || sess?.startDate || '';
    const resolvedEndDate = endStr || sess?.endDate || '';
    if (resolvedStartDate && resolvedEndDate && resolvedStartDate > resolvedEndDate) {
      return NextResponse.json({ success: false, message: 'Session Start date must be before Session End date.' }, { status: 400 });
    }

    const finalDuration = normalizedDuration || normalizeProgramDuration(prog.defaultDuration) || '2 Year';
    const parsedStartYear = resolvedStartDate.match(/(?:19|20)\d{2}/)?.[0];
    const parsedEndYear = resolvedEndDate.match(/(?:19|20)\d{2}/)?.[0];
    const sessionYear = sess?.year || (parsedStartYear ? parseInt(parsedStartYear, 10) : new Date().getFullYear());
    const sessionName =
      sess?.name ||
      (parsedStartYear && parsedEndYear
        ? parsedStartYear === parsedEndYear
          ? parsedStartYear
          : `${parsedStartYear} - ${parsedEndYear}`
        : `${sessionYear} - ${sessionYear + 1}`);
    const title = `${prog.name} — ${finalDuration} (${aff.name})`;
=======
    const sessionYear = sess?.year || new Date().getFullYear();
    const title = `${prog.name} — ${sess?.name || sessionYear} (${aff.name})`;
    const normalizedFeePlan = sanitizeFeePlan(feePlan);
>>>>>>> 0b7483f (programs , homework flow)

    const offering = await ProgramOffering.create({
      title,
      programId: prog._id,
      programName: prog.name,
      programCode: prog.code,
      categoryId: prog.category,
      categoryName: prog.categoryName,
      campusId: camp?._id,
      campusName: camp?.name || 'Main Campus',
      affiliationId: aff._id,
      affiliationName: aff.name,
      ...(sess?._id ? { sessionId: sess._id } : {}),
      sessionName,
      sessionYear,
      sessionStartDate: resolvedStartDate,
      sessionEndDate: resolvedEndDate,
      curriculumVersion: curriculumVersion || 'Standard v1.0',
      duration: finalDuration,
      academicPattern: prog.academicPattern,
      stageType: prog.stageType,
      totalStages: prog.totalStages,
      admissionStartDate: admissionStartDate || '',
      admissionEndDate: admissionEndDate || '',
      seatCapacity: parseInt(seatCapacity, 10) || 60,
      feePlan: normalizedFeePlan,
      documentRequirements: documentRequirements || [
        { name: 'Student Photograph', key: 'photo', required: true },
        { name: 'Student CNIC or B-Form', key: 'cnicFront', required: true },
        { name: 'Father / Guardian CNIC', key: 'cnicBack', required: true },
        { name: 'Matric / SSC Certificate & Marksheet', key: 'qualificationDocument', required: true }
      ],
      dynamicFieldSchema: dynamicFieldSchema || [],
      status: status || 'Approved',
      isActive: true
    });

    await Batch.create({
      name: `${prog.code} ${sessionYear} - Morning`,
      code: `${prog.code}-${String(sessionYear).slice(-2)}M`,
      offeringId: offering._id,
      programId: prog._id,
      shift: 'Morning',
      capacity: offering.seatCapacity,
      currentEnrolled: 0,
      sections: ['A', 'B'],
      status: 'Active'
    });

    return NextResponse.json({ success: true, data: offering }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 400 });
  }
}
