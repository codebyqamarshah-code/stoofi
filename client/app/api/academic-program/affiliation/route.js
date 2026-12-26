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
    const { data, error } = buildAffiliationPayload(body);
    if (error) {
      return NextResponse.json({ success: false, message: error }, { status: 400 });
    }

    const existing = await Affiliation.findOne({
      $or: [
        { name: { $regex: `^${escapeRegex(data.name)}$`, $options: 'i' } },
        { code: data.code }
      ]
    }).lean();

    if (existing) {
      return NextResponse.json(
        { success: false, message: `An affiliation with the name "${existing.name}" or code "${existing.code}" already exists.` },
        { status: 409 }
      );
    }

    const aff = await Affiliation.create(data);
    return NextResponse.json({ success: true, data: aff }, { status: 201 });
  } catch (error) {
    const message = error?.code === 11000
      ? 'An affiliation with this code already exists.'
      : error.message;
    return NextResponse.json({ success: false, message }, { status: 400 });
  }
}
