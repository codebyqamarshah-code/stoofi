import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { ProgramOffering, Affiliation, Batch, StudentEnrollment } from '@/lib/models';
import { ACTIVE_AFFILIATION_STATUSES } from '@/lib/academicUtils';
import { authenticateRequest } from '@/lib/authGuard';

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
    const body = await req.json();

    if (body.affiliationId) {
      const aff = await Affiliation.findById(body.affiliationId);
      if (!aff) return NextResponse.json({ success: false, message: 'Selected affiliation does not exist.' }, { status: 404 });
      if (!ACTIVE_AFFILIATION_STATUSES.includes(aff.authorizationStatus)) {
        return NextResponse.json(
          { success: false, message: `Cannot assign affiliation "${aff.name}": must be Approved or Affiliated (Status: ${aff.authorizationStatus}).` },
          { status: 400 }
        );
      }
      body.affiliationName = aff.name;
    }

    const offering = await ProgramOffering.findByIdAndUpdate(id, body, { new: true });
    if (!offering) return NextResponse.json({ success: false, message: 'Offering not found.' }, { status: 404 });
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
