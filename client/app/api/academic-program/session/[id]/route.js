import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { AcademicSession, ProgramOffering } from '@/lib/models';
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
    const body = await req.json();

    const existing = await AcademicSession.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Academic session not found.' }, { status: 404 });
    }

    const parsedStart = body.startYear !== undefined || body.year !== undefined
      ? parseInt(body.startYear ?? body.year, 10)
      : existing.year;
    const parsedEnd = body.endYear !== undefined && body.endYear !== ''
      ? parseInt(body.endYear, 10)
      : existing.endYear;

    if (!parsedStart || isNaN(parsedStart)) {
      return NextResponse.json({ success: false, message: 'Valid start year is required.' }, { status: 400 });
    }
    if (parsedEnd !== undefined && parsedEnd !== null && !isNaN(parsedEnd) && parsedEnd <= parsedStart) {
      return NextResponse.json({ success: false, message: 'End year must be greater than start year.' }, { status: 400 });
    }

    const resolvedStartDate = body.startDate !== undefined ? String(body.startDate || '').trim() : existing.startDate;
    const resolvedEndDate = body.endDate !== undefined ? String(body.endDate || '').trim() : existing.endDate;
    if (resolvedStartDate && resolvedEndDate && resolvedStartDate > resolvedEndDate) {
      return NextResponse.json({ success: false, message: 'Session start date must be before end date.' }, { status: 400 });
    }

    const nextName = body.name !== undefined
      ? String(body.name).trim()
      : (parsedEnd ? `${parsedStart}-${parsedEnd}` : existing.name);

    if (!nextName) {
      return NextResponse.json({ success: false, message: 'Session name is required.' }, { status: 400 });
    }

    const duplicate = await AcademicSession.findOne({
      _id: { $ne: id },
      name: { $regex: `^${escapeRegex(nextName)}$`, $options: 'i' }
    }).lean();
    if (duplicate) {
      return NextResponse.json({ success: false, message: `Session "${duplicate.name}" already exists.` }, { status: 409 });
    }

    if (body.isCurrent) {
      await AcademicSession.updateMany({ _id: { $ne: id } }, { $set: { isCurrent: false } });
    }

    const updated = await AcademicSession.findByIdAndUpdate(
      id,
      {
        name: nextName,
        year: parsedStart,
        startYear: parsedStart,
        ...(parsedEnd && !isNaN(parsedEnd) ? { endYear: parsedEnd } : {}),
        ...(resolvedStartDate !== undefined ? { startDate: resolvedStartDate } : {}),
        ...(resolvedEndDate !== undefined ? { endDate: resolvedEndDate } : {}),
        ...(body.isCurrent !== undefined ? { isCurrent: !!body.isCurrent } : {}),
        ...(body.status !== undefined ? { status: body.status } : {})
      },
      { new: true }
    );

    if (nextName !== existing.name) {
      await ProgramOffering.updateMany(
        { sessionId: updated._id },
        { $set: { sessionName: updated.name, sessionYear: updated.year } }
      ).catch(() => {});
    }

    return NextResponse.json({ success: true, data: updated });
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
    const count = await ProgramOffering.countDocuments({ sessionId: id });
    if (count > 0) {
      return NextResponse.json(
        { success: false, message: `Cannot delete: ${count} program offering(s) reference this session.` },
        { status: 400 }
      );
    }
    const deleted = await AcademicSession.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Academic session not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'Academic session deleted successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
