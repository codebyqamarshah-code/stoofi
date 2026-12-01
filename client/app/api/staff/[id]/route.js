import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Staff, Teacher, User } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';
import {
  enrichStaffWithHrDetails,
  parseStaffRequestBody,
  resolveDepartmentRef,
  resolveDesignationRef
} from '@/lib/hrSync.service';

export async function GET(req, { params }) {
  try {
    const { error: authError } = await authenticateRequest(req);
    if (authError) return authError;

    await connectDB();
    const { id } = await params;
    if (!id || id === 'undefined' || id === 'null') {
      return NextResponse.json({ success: false, message: 'Invalid staff ID' }, { status: 400 });
    }

    let staff = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      staff = await Staff.findById(id).lean();
    }
    if (!staff) {
      staff = await Staff.findOne({
        $or: [
          { staffNo: id },
          { email: id },
          { mobile: id },
          { phone: id }
        ]
      }).lean();
    }

    if (!staff && mongoose.Types.ObjectId.isValid(id)) {
      const teacher = await Teacher.findById(id).lean();
      if (teacher) {
        staff = {
          ...teacher,
          role: 'Teacher',
          designation: teacher.designation || 'Senior Faculty',
          department: teacher.department || (teacher.assignedClass ? `${teacher.assignedClass} Academic Dept` : 'Academics')
        };
      }
    }

    if (!staff) {
      return NextResponse.json({ success: false, message: 'Staff not found' }, { status: 404 });
    }

    const [enriched] = await enrichStaffWithHrDetails([staff]);
    const fullName = `${enriched.firstName || ''} ${enriched.lastName || ''}`.trim() || enriched.name || 'Staff Member';
    const photo = enriched.staffPhoto || enriched.photo || null;
    const phone = enriched.mobile || enriched.phone || enriched.emergencyMobile || '';

    return NextResponse.json({
      success: true,
      data: {
        ...enriched,
        id: String(enriched._id || id),
        _id: String(enriched._id || id),
        name: fullName,
        phone,
        mobile: phone,
        photo,
        staffPhoto: photo
      }
    });
  } catch (error) {
    console.error('API /staff/[id] GET error:', error);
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
    if (!id || id === 'undefined' || id === 'null') {
      return NextResponse.json({ success: false, message: 'Invalid staff ID' }, { status: 400 });
    }

    const body = await parseStaffRequestBody(req);

    // Strip immutable & sensitive fields so client payload cannot alter ownership or credentials
    delete body._id;
    delete body.id;
    delete body.__v;
    delete body.createdAt;
    delete body.updatedAt;
    delete body.user;
    delete body.password;

    if (body.firstName !== undefined) {
      body.firstName = String(body.firstName || '').trim();
      if (!body.firstName) {
        return NextResponse.json({ success: false, message: 'First name cannot be empty' }, { status: 400 });
      }
    }
    if (body.lastName !== undefined) {
      body.lastName = String(body.lastName || '').trim();
    }
    if (body.firstName !== undefined || body.lastName !== undefined) {
      const fn = body.firstName || '';
      const ln = body.lastName || '';
      if (`${fn} ${ln}`.trim()) {
        body.name = `${fn} ${ln}`.trim();
      }
    }

    // Coerce numeric payroll fields cleanly
    ['basicSalary', 'allowances', 'deductions'].forEach(numKey => {
      if (body[numKey] !== undefined) {
        const parsed = Number(body[numKey]);
        body[numKey] = Number.isFinite(parsed) ? parsed : 0;
      }
    });
    if (body.basicSalary !== undefined) {
      body.salary = body.basicSalary;
    }

    if (body.mobile !== undefined) {
      body.mobile = String(body.mobile || '').trim();
      if (!body.phone) body.phone = body.mobile;
    }

    if (body.status !== undefined) {
      body.loginEnabled = body.status !== 'Inactive';
    }

    // Canonical photo handling
    const photoData = body.photo || body.staffPhoto || '';
    if (photoData) {
      body.photo = photoData;
      delete body.staffPhoto;
    }

    // Resolve Department & Designation references if present
    if (body.departmentId !== undefined || body.department !== undefined) {
      const deptRef = await resolveDepartmentRef({
        departmentId: body.departmentId,
        department: body.department
      });
      body.departmentId = deptRef.departmentId;
      body.department = deptRef.department;
      body.departmentCode = deptRef.departmentCode || body.departmentCode || '';
    }
    if (body.designationId !== undefined || body.designation !== undefined) {
      const desigRef = await resolveDesignationRef({
        designationId: body.designationId,
        designation: body.designation
      });
      body.designationId = desigRef.designationId;
      body.designation = desigRef.designation;
      body.designationCode = desigRef.designationCode || body.designationCode || '';
    }

    let updated = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      updated = await Staff.findByIdAndUpdate(id, { $set: body }, { new: true });
    }
    if (!updated) {
      updated = await Staff.findOneAndUpdate({ staffNo: id }, { $set: body }, { new: true });
    }

    if (!updated) {
      return NextResponse.json({ success: false, message: 'Staff not found' }, { status: 404 });
    }

    const updatedObj = updated.toObject ? updated.toObject() : { ...updated._doc };
    const p = updatedObj.photo || updatedObj.staffPhoto || null;
    updatedObj.photo = p;
    updatedObj.staffPhoto = p;
    updatedObj.id = String(updatedObj._id);

    // Keep linked User profile name/status synced cleanly without modifying password
    const userFilter = updatedObj.user
      ? { _id: updatedObj.user }
      : (updatedObj.email ? { email: String(updatedObj.email).trim().toLowerCase() } : null);
    if (userFilter) {
      const userSync = {};
      if (updatedObj.name) userSync.name = updatedObj.name;
      if (updatedObj.status === 'Active' || updatedObj.status === 'Inactive') {
        userSync.status = updatedObj.status;
        userSync.loginEnabled = updatedObj.status === 'Active';
      }
      if (photoData) userSync.avatar = photoData;
      if (Object.keys(userSync).length > 0) {
        await User.updateOne(userFilter, { $set: userSync }).catch(() => {});
      }
    }

    return NextResponse.json({
      success: true,
      data: updatedObj,
      message: 'Staff updated successfully'
    });
  } catch (error) {
    console.error('API /staff/[id] PUT error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  try {
    await connectDB();

    const { user, error } = await authenticateRequest(req, {
      requireCanDelete: true,
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (error) return error;

    const { id } = await params;
    if (!id || id === 'undefined' || id === 'null') {
      return NextResponse.json({ success: false, message: 'Invalid staff ID' }, { status: 400 });
    }

    let existing = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      existing = await Staff.findById(id).lean();
    }
    if (!existing) {
      existing = await Staff.findOne({ staffNo: id }).lean();
    }
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Staff not found' }, { status: 404 });
    }

    // Prevent self-deletion while actively logged in
    const existingEmail = String(existing.email || '').trim().toLowerCase();
    const userEmail = String(user?.email || '').trim().toLowerCase();
    if ((existing.user && String(existing.user) === String(user?._id)) || (existingEmail && existingEmail === userEmail)) {
      return NextResponse.json({
        success: false,
        message: 'You cannot delete your own active administrative staff record while logged in.'
      }, { status: 400 });
    }

    const deleted = await Staff.findByIdAndDelete(existing._id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Staff not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: 'Staff removed successfully',
      data: {}
    });
  } catch (error) {
    console.error('API /staff/[id] DELETE error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
