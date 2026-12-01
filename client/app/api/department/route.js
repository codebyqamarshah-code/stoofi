import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Department } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';
import { normalizeHrCode } from '@/lib/hrUtils';

export async function GET(req) {
  try {
    const { error: authError } = await authenticateRequest(req);
    if (authError) return authError;

    await connectDB();
    const departments = await Department.find().sort({ createdAt: -1 }).lean();
    const normalized = (departments || []).map(d => ({
      ...d,
      id: String(d._id),
      code: normalizeHrCode(d.code || '')
    }));
    return NextResponse.json({
      success: true,
      data: normalized
    });
  } catch (error) {
    console.error('API /department GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch departments' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const body = await req.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const code = normalizeHrCode(body?.code);
    const description = typeof body?.description === 'string' ? body.description.trim() : '';

    if (!name) {
      return NextResponse.json({ success: false, message: 'Department name is required' }, { status: 400 });
    }

    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const dupConditions = [{ name: { $regex: `^${escapedName}$`, $options: 'i' } }];
    if (code) {
      const escapedCode = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      dupConditions.push({ code: { $regex: `^${escapedCode}$`, $options: 'i' } });
    }

    const existing = await Department.findOne({ $or: dupConditions }).lean();
    if (existing) {
      return NextResponse.json({
        success: false,
        message: existing.name?.toLowerCase() === name.toLowerCase()
          ? `Department "${name}" already exists.`
          : `Department code "${code}" is already in use.`
      }, { status: 400 });
    }

    const created = await Department.create({ name, code, description });
    const obj = created.toObject ? created.toObject() : created;

    return NextResponse.json({
      success: true,
      data: { ...obj, id: String(obj._id) },
      message: 'Department created successfully'
    }, { status: 201 });
  } catch (error) {
    console.error('API /department POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to create department' }, { status: 500 });
  }
}
