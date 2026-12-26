import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { AcademicSession } from '@/lib/models';
import { ensureAcademicHierarchySeeded } from '@/lib/academicSeed.service';
import { authenticateRequest } from '@/lib/authGuard';

export async function GET(req) {
  try {
    const { error: authError } = await authenticateRequest(req);
    if (authError) return authError;

    await connectDB();
    await ensureAcademicHierarchySeeded();
    const sessions = await AcademicSession.find().sort({ year: -1 }).lean();
    return NextResponse.json({ success: true, data: sessions });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

const escapeRegex = (val) => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function POST(req) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const body = await req.json();
    const { name, year, startYear, endYear, startDate, endDate, isCurrent, status } = body;

    const parsedStart = parseInt(startYear ?? year, 10);
    const parsedEnd = endYear !== undefined && endYear !== null && endYear !== ''
      ? parseInt(endYear, 10)
      : NaN;

    if (!parsedStart || isNaN(parsedStart) || parsedStart < 1990 || parsedStart > 2100) {
      return NextResponse.json({ success: false, message: 'Valid start year is required.' }, { status: 400 });
    }

    if (!isNaN(parsedEnd) && parsedEnd <= parsedStart) {
      return NextResponse.json({ success: false, message: 'End year must be greater than start year.' }, { status: 400 });
    }

    if (startDate && endDate && String(startDate).trim() > String(endDate).trim()) {
      return NextResponse.json({ success: false, message: 'Session start date must be before end date.' }, { status: 400 });
    }

    const effectiveEnd = !isNaN(parsedEnd) ? parsedEnd : parsedStart + 2;
    const resolvedStartDate = startDate ? String(startDate).trim() : `${parsedStart}-08-01`;
    const resolvedEndDate = endDate ? String(endDate).trim() : `${effectiveEnd}-06-30`;

    if (resolvedStartDate && resolvedEndDate && resolvedStartDate > resolvedEndDate) {
      return NextResponse.json({ success: false, message: 'Session start date must be before end date.' }, { status: 400 });
    }

    const sessionName = String(name || `${parsedStart}-${effectiveEnd}`).trim();

    if (!sessionName) {
      return NextResponse.json({ success: false, message: 'Session name is required.' }, { status: 400 });
    }

    const dupConditions = [{ name: { $regex: `^${escapeRegex(sessionName)}$`, $options: 'i' } }];
    if (!isNaN(parsedEnd)) {
      dupConditions.push({ year: parsedStart, endYear: parsedEnd });
      dupConditions.push({ name: { $regex: `^${parsedStart}-${parsedEnd}(\\b|\\s|\\()`, $options: 'i' } });
    }
    const existing = await AcademicSession.findOne({ $or: dupConditions }).lean();
    if (existing) {
      return NextResponse.json(
        { success: false, message: `Academic session "${existing.name}" already exists.` },
        { status: 409 }
      );
    }

    if (isCurrent) {
      await AcademicSession.updateMany({}, { $set: { isCurrent: false } });
    }
    const s = await AcademicSession.create({
      name: sessionName,
      year: parsedStart,
      startYear: parsedStart,
      endYear: effectiveEnd,
      startDate: resolvedStartDate,
      endDate: resolvedEndDate,
      isCurrent: !!isCurrent,
      status: status || 'Active'
    });
    return NextResponse.json({ success: true, data: s }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 400 });
  }
}
