import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Staff, Teacher, User } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';
import {
  enrichStaffWithHrDetails,
  parseStaffRequestBody,
  resolveDepartmentRef,
  resolveDesignationRef
} from '@/lib/hrSync.service';

export async function GET(req) {
  try {
    const { error: authError } = await authenticateRequest(req);
    if (authError) return authError;

    await connectDB();

    const { searchParams } = new URL(req.url);
    const role = searchParams.get('role') || '';
    const limit = parseInt(searchParams.get('limit') || '100', 10);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const search = searchParams.get('search') || '';
    const staffNo = searchParams.get('staffNo') || '';

    const query = {};
    if (search) {
      query.$or = [
        { firstName: { $regex: search, $options: 'i' } },
        { lastName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { mobile: { $regex: search, $options: 'i' } },
        { staffNo: { $regex: search, $options: 'i' } },
        { department: { $regex: search, $options: 'i' } },
        { departmentCode: { $regex: search, $options: 'i' } },
        { designation: { $regex: search, $options: 'i' } },
        { designationCode: { $regex: search, $options: 'i' } }
      ];
    }
    if (staffNo) {
      query.staffNo = { $regex: staffNo.trim(), $options: 'i' };
    }
    if (role && role !== 'All' && role !== 'all') {
      query.role = { $regex: new RegExp(`^${role.trim()}$`, 'i') };
    }

    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      Staff.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Staff.countDocuments(query)
    ]);

    // Fallback check Teacher model if empty
    let rawList = data;
    if (rawList.length === 0 && (role === 'Teacher' || !role || role === 'All')) {
      const teacherQuery = {};
      if (search) {
        teacherQuery.$or = [
          { firstName: { $regex: search, $options: 'i' } },
          { lastName: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } }
        ];
      }
      const teachers = await Teacher.find(teacherQuery).limit(limit).lean();
      if (teachers.length > 0) {
        rawList = teachers.map(t => ({
          ...t,
          role: 'Teacher',
          designation: t.designation || 'Senior Faculty',
          department: t.department || (t.assignedClass ? `${t.assignedClass} Academic Dept` : 'Academics')
        }));
      }
    }

    const enrichedStaff = await enrichStaffWithHrDetails(rawList);

    // Sync avatar photos and login permission status from associated User docs
    const emails = enrichedStaff.map(s => s.email?.trim().toLowerCase()).filter(Boolean);
    const userDocs = emails.length > 0
      ? await User.find({ email: { $in: emails } }).select('email avatar status loginEnabled').lean().catch(() => [])
      : [];
    const userMap = {};
    (userDocs || []).forEach(u => {
      if (u.email) userMap[u.email.toLowerCase()] = u;
    });

    const result = enrichedStaff.map(s => {
      const id = (s._id || s.id || '').toString();
      const fullName = `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.name || 'Staff Member';
      const phone = s.mobile || s.phone || s.emergencyMobile || '';
      const emailLower = (s.email || '').trim().toLowerCase();
      const matchedUser = userMap[emailLower];
      const rawAvatar = matchedUser?.avatar || s.staffPhoto || s.photo || '';
      const hasImg = Boolean(rawAvatar && typeof rawAvatar === 'string' && rawAvatar.trim());
      const photo = hasImg ? (rawAvatar.startsWith('data:') ? rawAvatar : `/api/staff/${id}/photo`) : null;
      const loginEnabled = s.loginEnabled !== false && matchedUser?.status !== 'Inactive' && matchedUser?.loginEnabled !== false;

      return {
        ...s,
        id,
        _id: id,
        name: fullName,
        fullName,
        phone,
        mobile: phone,
        photo,
        staffPhoto: photo,
        avatar: rawAvatar || photo,
        hasPhoto: hasImg,
        status: s.status || (loginEnabled ? 'Active' : 'Inactive'),
        loginEnabled,
      };
    });

    return NextResponse.json({
      success: true,
      data: result,
      pagination: {
        total: Math.max(total, result.length),
        page,
        limit,
        totalPages: Math.ceil(Math.max(total, result.length) / limit) || 1
      }
    });
  } catch (error) {
    console.error('API /staff GET error:', error);
    return NextResponse.json({
      success: false,
      message: error.message || 'Failed to fetch staff'
    }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const body = await parseStaffRequestBody(req);

    if (!body.firstName || !String(body.firstName).trim()) {
      return NextResponse.json({ success: false, message: 'First name is required' }, { status: 400 });
    }

    body.firstName = String(body.firstName).trim();
    if (body.lastName !== undefined) body.lastName = String(body.lastName || '').trim();
    if (!body.role) body.role = 'Teacher';

    // Auto-generate staffNo if not provided
    if (!body.staffNo || !String(body.staffNo).trim()) {
      const [allStaff, allTeachers] = await Promise.all([
        Staff.find({}, 'staffNo').lean().catch(() => []),
        Teacher.find({}, 'staffNo teacherId').lean().catch(() => [])
      ]);
      let maxNum = 0;
      const scanNum = (str) => {
        if (!str) return;
        const m = String(str).match(/PRCS(\d+)/i) || String(str).match(/(\d+)/);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num > maxNum) maxNum = num;
        }
      };
      (allStaff || []).forEach(s => scanNum(s.staffNo));
      (allTeachers || []).forEach(t => { scanNum(t.staffNo); scanNum(t.teacherId); });
      body.staffNo = `PRCS${String(maxNum + 1).padStart(4, '0')}`;
    }

    const photoData = body.photo || body.staffPhoto || '';
    if (photoData) {
      body.photo = photoData;
      delete body.staffPhoto;
    }

    // Resolve live Department and Designation references & codes
    const [deptRef, desigRef] = await Promise.all([
      resolveDepartmentRef({ departmentId: body.departmentId, department: body.department }),
      resolveDesignationRef({ designationId: body.designationId, designation: body.designation })
    ]);
    if (deptRef.department) {
      body.departmentId = deptRef.departmentId;
      body.department = deptRef.department;
      body.departmentCode = deptRef.departmentCode || body.departmentCode || '';
    }
    if (desigRef.designation) {
      body.designationId = desigRef.designationId;
      body.designation = desigRef.designation;
      body.designationCode = desigRef.designationCode || body.designationCode || '';
    }

    const created = await Staff.create(body);
    const createdObj = created.toObject ? created.toObject() : created;
    const id = createdObj._id.toString();

    return NextResponse.json({
      success: true,
      data: {
        ...createdObj,
        id,
        _id: id,
        name: `${createdObj.firstName || ''} ${createdObj.lastName || ''}`.trim() || 'Staff Member',
        phone: createdObj.mobile || createdObj.phone || '',
        photo: createdObj.staffPhoto || createdObj.photo || null,
        staffPhoto: createdObj.staffPhoto || createdObj.photo || null
      },
      message: 'Staff member saved successfully!'
    }, { status: 201 });
  } catch (error) {
    console.error('API /staff POST error:', error);
    return NextResponse.json({
      success: false,
      message: error.message || 'Failed to save staff record'
    }, { status: 500 });
  }
}
