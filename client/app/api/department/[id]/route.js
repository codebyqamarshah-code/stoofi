import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Department } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';
import { normalizeHrCode } from '@/lib/hrUtils';
import { propagateDepartmentUpdate, detachDeletedDepartment } from '@/lib/hrSync.service';

export async function PUT(req, { params }) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid department ID' }, { status: 400 });
    }

    const existing = await Department.findById(id).lean();
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Department not found' }, { status: 404 });
    }

    const body = await req.json();
    const updateData = {};

    if (body.name !== undefined) {
      const name = String(body.name || '').trim();
      if (!name) {
        return NextResponse.json({ success: false, message: 'Department name is required' }, { status: 400 });
      }
      updateData.name = name;
    }
    if (body.code !== undefined) {
      updateData.code = normalizeHrCode(body.code);
    }
    if (body.description !== undefined) {
      updateData.description = String(body.description || '').trim();
    }

    const dupConditions = [];
    if (updateData.name) {
      const escapedName = updateData.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      dupConditions.push({ name: { $regex: `^${escapedName}$`, $options: 'i' } });
    }
    if (updateData.code) {
      const escapedCode = updateData.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      dupConditions.push({ code: { $regex: `^${escapedCode}$`, $options: 'i' } });
    }
    if (dupConditions.length > 0) {
      const conflict = await Department.findOne({ _id: { $ne: id }, $or: dupConditions }).lean();
      if (conflict) {
        return NextResponse.json({
          success: false,
          message: conflict.name?.toLowerCase() === (updateData.name || '').toLowerCase()
            ? `Department "${updateData.name}" already exists.`
            : `Department code "${updateData.code}" is already in use.`
        }, { status: 400 });
      }
    }

    const updated = await Department.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Department not found' }, { status: 404 });
    }

    await propagateDepartmentUpdate(updated, existing.name);
    const obj = updated.toObject ? updated.toObject() : updated;

    return NextResponse.json({
      success: true,
      data: { ...obj, id: String(obj._id) },
      message: 'Department updated successfully'
    });
  } catch (error) {
    console.error('API /department/[id] PUT error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to update department' }, { status: 500 });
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
      return NextResponse.json({ success: false, message: 'Invalid department ID' }, { status: 400 });
    }

    const deleted = await Department.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Department not found' }, { status: 404 });
    }

    await detachDeletedDepartment(id);

    return NextResponse.json({
      success: true,
      message: 'Department deleted successfully',
      data: {}
    });
  } catch (error) {
    console.error('API /department/[id] DELETE error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to delete department' }, { status: 500 });
  }
}
