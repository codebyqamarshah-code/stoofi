import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Affiliation, ProgramOffering, StudentEnrollment } from '@/lib/models';
import { buildAffiliationPayload } from '@/lib/academicUtils';
import { authenticateRequest } from '@/lib/authGuard';

const escapeRegex = (val) => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function PUT(req, { params }) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid affiliation ID.' }, { status: 400 });
    }

    const existing = await Affiliation.findById(id).lean();
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Affiliation not found.' }, { status: 404 });
    }

    const body = await req.json();
<<<<<<< HEAD
    const { data, error } = buildAffiliationPayload(body, { partial: true });
    if (error) {
      return NextResponse.json({ success: false, message: error }, { status: 400 });
    }

    const nextFrom = data.validityFrom !== undefined ? data.validityFrom : existing.validityFrom;
    const nextTo = data.validityTo !== undefined ? data.validityTo : existing.validityTo;
    if (nextFrom && nextTo && nextFrom > nextTo) {
      return NextResponse.json({ success: false, message: 'Validity start date must be before end date.' }, { status: 400 });
    }

    if (data.code) {
      const duplicate = await Affiliation.findOne({ code: data.code, _id: { $ne: id } }).lean();
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: `An affiliation with code "${data.code}" already exists.` },
          { status: 400 }
=======
    const updatePayload = { ...body };
    if (updatePayload.name !== undefined) {
      updatePayload.name = String(updatePayload.name).trim();
    }
    if (updatePayload.code !== undefined) {
      updatePayload.code = String(updatePayload.code).trim().toUpperCase();
    }

    if (updatePayload.name || updatePayload.code) {
      const orChecks = [];
      if (updatePayload.name) {
        orChecks.push({ name: { $regex: `^${escapeRegex(updatePayload.name)}$`, $options: 'i' } });
      }
      if (updatePayload.code) {
        orChecks.push({ code: updatePayload.code });
      }
      const duplicate = await Affiliation.findOne({ _id: { $ne: id }, $or: orChecks }).lean();
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: `Another affiliation already uses "${duplicate.name}" or "${duplicate.code}".` },
          { status: 409 }
>>>>>>> 0b7483f (programs , homework flow)
        );
      }
    }

<<<<<<< HEAD
    const aff = await Affiliation.findByIdAndUpdate(id, data, { new: true, runValidators: true });
    if (!aff) return NextResponse.json({ success: false, message: 'Affiliation not found.' }, { status: 404 });

    if (aff.name !== existing.name) {
      await Promise.all([
        ProgramOffering.updateMany({ affiliationId: id }, { $set: { affiliationName: aff.name } }),
        StudentEnrollment.updateMany({ affiliationId: id }, { $set: { affiliationName: aff.name } })
      ]);
=======
    const aff = await Affiliation.findByIdAndUpdate(id, updatePayload, { new: true, runValidators: true });
    if (!aff) return NextResponse.json({ success: false, message: 'Affiliation not found.' }, { status: 404 });

    if (updatePayload.name) {
      await ProgramOffering.updateMany(
        { affiliationId: aff._id },
        { $set: { affiliationName: aff.name } }
      ).catch(() => {});
>>>>>>> 0b7483f (programs , homework flow)
    }

    return NextResponse.json({ success: true, data: aff });
  } catch (error) {
    const message = error?.code === 11000
      ? 'An affiliation with this code already exists.'
      : error.message;
    return NextResponse.json({ success: false, message }, { status: 400 });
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
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid affiliation ID.' }, { status: 400 });
    }

    const [offeringCount, enrollmentCount] = await Promise.all([
      ProgramOffering.countDocuments({ affiliationId: id }),
      StudentEnrollment.countDocuments({ affiliationId: id })
    ]);

    if (offeringCount > 0) {
      return NextResponse.json(
        { success: false, message: `Cannot delete: ${offeringCount} offering(s) use this affiliation.` },
        { status: 400 }
      );
    }
    if (enrollmentCount > 0) {
      return NextResponse.json(
        { success: false, message: `Cannot delete: ${enrollmentCount} student enrollment(s) use this affiliation.` },
        { status: 400 }
      );
    }

    const deleted = await Affiliation.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Affiliation not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'Affiliation deleted successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
