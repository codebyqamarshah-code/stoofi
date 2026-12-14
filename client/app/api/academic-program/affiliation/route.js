import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Affiliation } from '@/lib/models';
import { ensureAcademicHierarchySeeded } from '@/lib/academicSeed.service';
import { buildAffiliationPayload } from '@/lib/academicUtils';
import { authenticateRequest } from '@/lib/authGuard';

export async function GET(req) {
  try {
    const { error: authError } = await authenticateRequest(req);
    if (authError) return authError;

    await connectDB();
    await ensureAcademicHierarchySeeded();
    const affiliations = await Affiliation.find().sort({ name: 1 }).lean();
    return NextResponse.json({ success: true, data: affiliations });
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
<<<<<<< HEAD
    const { data, error } = buildAffiliationPayload(body);
    if (error) {
      return NextResponse.json({ success: false, message: error }, { status: 400 });
    }

    const existingByCode = await Affiliation.findOne({ code: data.code }).lean();
    if (existingByCode) {
      return NextResponse.json(
        { success: false, message: `An affiliation with code "${data.code}" already exists.` },
        { status: 400 }
      );
    }

    const aff = await Affiliation.create(data);
=======
    const { name, code, type, approvalReference, verificationEvidence, validityFrom, validityTo, contactPerson, contactPhone, contactEmail, address, authorizationStatus, isActive } = body;
    const trimmedName = String(name || '').trim();
    const normalizedCode = String(code || '').trim().toUpperCase();
    if (!trimmedName || !normalizedCode) {
      return NextResponse.json({ success: false, message: 'Affiliation name and code are required.' }, { status: 400 });
    }

    const existing = await Affiliation.findOne({
      $or: [
        { name: { $regex: `^${escapeRegex(trimmedName)}$`, $options: 'i' } },
        { code: normalizedCode }
      ]
    }).lean();

    if (existing) {
      return NextResponse.json(
        { success: false, message: `An affiliation with the name "${existing.name}" or code "${existing.code}" already exists.` },
        { status: 409 }
      );
    }

    const aff = await Affiliation.create({
      name: trimmedName,
      code: normalizedCode,
      type: type || 'Technical Board',
      approvalReference: approvalReference || '',
      verificationEvidence: verificationEvidence || '',
      validityFrom: validityFrom || '',
      validityTo: validityTo || '',
      contactPerson: contactPerson || '',
      contactPhone: contactPhone || '',
      contactEmail: contactEmail || '',
      address: address || '',
      authorizationStatus: authorizationStatus || 'Approved',
      isActive: isActive !== false
    });
>>>>>>> 0b7483f (programs , homework flow)
    return NextResponse.json({ success: true, data: aff }, { status: 201 });
  } catch (error) {
    const message = error?.code === 11000
      ? 'An affiliation with this code already exists.'
      : error.message;
    return NextResponse.json({ success: false, message }, { status: 400 });
  }
}
