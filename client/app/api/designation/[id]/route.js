import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Designation } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';
import { normalizeHrCode } from '@/lib/hrUtils';
import { resolveDepartmentRef, propagateDesignationUpdate, detachDeletedDesignation } from '@/lib/hrSync.service';

export async function PUT(req, { params }) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid designation ID' }, { status: 400 });
    }

    const existing = await Designation.findById(id).lean();
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Designation not found' }, { status: 404 });
    }

    const body = await req.json();
    const updateData = {};

    if (body.name !== undefined) {
      const name = String(body.name || '').trim();
      if (!name) {
        return NextResponse.json({ success: false, message: 'Designation name is required' }, { status: 400 });
      }
      updateData.name = name;
    }

    if (body.code !== undefined) {
      const code = normalizeHrCode(body.code);
      if (code) {
        const escapedCode = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const conflict = await Designation.findOne({ _id: { $ne: id }, code: { $regex: `^${escapedCode}$`, $options: 'i' } }).lean();
        if (conflict) {
          return NextResponse.json({ success: false, message: `Designation code "${code}" is already in use.` }, { status: 400 });
        }
      }
      updateData.code = code;
    }

    if (body.departmentId !== undefined || body.department !== undefined) {
      const rawId = String(body.departmentId || '').trim();
      const rawName = String(body.department || '').trim();
      if (!rawId && !rawName) {
        updateData.departmentId = '';
        updateData.department = '';
        updateData.departmentCode = '';
      } else {
        const deptRef = await resolveDepartmentRef({
          departmentId: rawId,
          department: rawName
        });
        updateData.departmentId = deptRef.departmentId;
        updateData.department = deptRef.department;
        updateData.departmentCode = deptRef.departmentCode;
      }
    }

    if (body.description !== undefined) {
      updateData.description = String(body.description || '').trim();
    }

    const updated = await Designation.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Designation not found' }, { status: 404 });
    }

    await propagateDesignationUpdate(updated, existing.name);
    const obj = updated.toObject ? updated.toObject() : updated;

    return NextResponse.json({
      success: true,
      data: { ...obj, id: String(obj._id) },
      message: 'Designation updated successfully'
    });
  } catch (error) {
    console.error('API /designation/[id] PUT error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to update designation' }, { status: 500 });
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
      return NextResponse.json({ success: false, message: 'Invalid designation ID' }, { status: 400 });
    }

    const deleted = await Designation.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Designation not found' }, { status: 404 });
    }

    await detachDeletedDesignation(id);

    return NextResponse.json({
      success: true,
      message: 'Designation deleted successfully',
      data: {}
    });
  } catch (error) {
    console.error('API /designation/[id] DELETE error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to delete designation' }, { status: 500 });
  }
}
