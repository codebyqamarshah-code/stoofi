import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Designation } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';
import { normalizeHrCode } from '@/lib/hrUtils';
import { enrichDesignationsWithDepartments, resolveDepartmentRef } from '@/lib/hrSync.service';

export async function GET(req) {
  try {
    const { error: authError } = await authenticateRequest(req);
    if (authError) return authError;

    await connectDB();
    const designations = await Designation.find().sort({ createdAt: -1 }).lean();
    const enriched = await enrichDesignationsWithDepartments(designations);

    return NextResponse.json({
      success: true,
      data: enriched
    });
  } catch (error) {
    console.error('API /designation GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch designations' }, { status: 500 });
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
      return NextResponse.json({ success: false, message: 'Designation name is required' }, { status: 400 });
    }

    if (code) {
      const escapedCode = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const existingCode = await Designation.findOne({ code: { $regex: `^${escapedCode}$`, $options: 'i' } }).lean();
      if (existingCode) {
        return NextResponse.json({ success: false, message: `Designation code "${code}" is already in use.` }, { status: 400 });
      }
    }

    const deptRef = await resolveDepartmentRef({
      departmentId: body?.departmentId,
      department: body?.department
    });

    const created = await Designation.create({
      name,
      code,
      departmentId: deptRef.departmentId,
      department: deptRef.department,
      departmentCode: deptRef.departmentCode,
      description
    });
    const obj = created.toObject ? created.toObject() : created;

    return NextResponse.json({
      success: true,
      data: { ...obj, id: String(obj._id) },
      message: 'Designation created successfully'
    }, { status: 201 });
  } catch (error) {
    console.error('API /designation POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to create designation' }, { status: 500 });
  }
}
