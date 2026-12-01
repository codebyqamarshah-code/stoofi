import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { ProgramOffering, Program, Affiliation, Campus, AcademicSession, Batch, StudentEnrollment } from '@/lib/models';
import { ACTIVE_AFFILIATION_STATUSES } from '@/lib/academicUtils';
import { authenticateRequest } from '@/lib/authGuard';
import { syncOfferingSessionToStudents } from '@/lib/liveSession.service';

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

    if (updates.programId) {
      const prog = await Program.findById(updates.programId);
      if (!prog) return NextResponse.json({ success: false, message: 'Selected program does not exist.' }, { status: 404 });
      updates.programName = prog.name;
      updates.programCode = prog.code;
      updates.categoryId = prog.category;
      updates.categoryName = prog.categoryName;
      updates.duration = prog.defaultDuration;
      updates.academicPattern = prog.academicPattern;
      updates.stageType = prog.stageType;
      updates.totalStages = prog.totalStages;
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
    if (updates.sessionId) {
      resolvedSess = await AcademicSession.findById(updates.sessionId);
      if (resolvedSess) {
        updates.sessionName = resolvedSess.name;
        updates.sessionYear = resolvedSess.year;
      }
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

    const nextProgName = updates.programName || existing.programName;
    const nextSessName = updates.sessionName || existing.sessionName;
    const nextAffName = updates.affiliationName || existing.affiliationName;
    updates.title = `${nextProgName} — ${nextSessName} (${nextAffName})`;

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
