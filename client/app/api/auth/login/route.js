import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { User, Student, Staff, Teacher } from '@/lib/models';
import bcrypt from 'bcryptjs';
import { signToken } from '@/lib/jwt-secret';
import { escapeRegex } from '@/lib/attendanceUtils';

async function findStudentByIdentifier(rawIdentifier) {
  const clean = String(rawIdentifier || '').trim();
  if (!clean) return null;
  const compact = clean.replace(/[\s-]/g, '');
  const exactEscaped = escapeRegex(clean);
  const compactRegex = compact.split('').map(escapeRegex).join('[\\s-]*');

  return Student.findOne({
    $or: [
      { admissionNo: { $regex: `^${exactEscaped}$`, $options: 'i' } },
      { rollNo: { $regex: `^${exactEscaped}$`, $options: 'i' } },
      { admissionNo: { $regex: `^${compactRegex}$`, $options: 'i' } },
      { rollNo: { $regex: `^${compactRegex}$`, $options: 'i' } }
    ]
  }).lean();
}

async function findLinkedUserForStudent(studentRef) {
  const userOr = [{ referenceId: studentRef._id }];
  if (studentRef.user) userOr.push({ _id: studentRef.user });
  if (studentRef.admissionNo) {
    const admEsc = escapeRegex(studentRef.admissionNo);
    userOr.push({ admissionNo: { $regex: `^${admEsc}$`, $options: 'i' } });
    userOr.push({ username: { $regex: `^${admEsc}$`, $options: 'i' } });
  }
  if (studentRef.rollNo) {
    const rollEsc = escapeRegex(studentRef.rollNo);
    userOr.push({ rollNo: { $regex: `^${rollEsc}$`, $options: 'i' } });
  }
  if (studentRef.email && String(studentRef.email).trim()) {
    userOr.push({ email: String(studentRef.email).trim().toLowerCase() });
  }
  return User.findOne({ $or: userOr }).select('+password');
}

function getStudentDisplayName(studentRef) {
  return (
    studentRef.studentName ||
    studentRef.fullName ||
    studentRef.name ||
    `${studentRef.firstName || ''} ${studentRef.lastName || ''}`.trim() ||
    'Student'
  );
}

export async function POST(req) {
  try {
    await connectDB();

    const body = await req.json();
    const { email, identifier, password, loginMode } = body || {};
    const rawIdentifier = String(identifier || email || '').trim();
    const cleanLower = rawIdentifier.toLowerCase();

    if (!rawIdentifier) {
      return NextResponse.json(
        {
          success: false,
          message: loginMode === 'student'
            ? 'Please enter your Admission Number or Roll Number.'
            : 'Please provide email and password.'
        },
        { status: 400 }
      );
    }

    let user = null;
    let studentRef = null;
    const isExplicitStudent = loginMode === 'student';
    const isExplicitStaff = loginMode === 'staff';

    // ── STUDENT LOGIN: strictly Admission Number OR Roll Number (NO email) ──
    if (isExplicitStudent) {
      if (rawIdentifier.includes('@')) {
        return NextResponse.json(
          {
            success: false,
            message: 'Students must log in using their Admission Number or Roll Number, not email.'
          },
          { status: 400 }
        );
      }

      studentRef = await findStudentByIdentifier(rawIdentifier);
      if (!studentRef) {
        return NextResponse.json(
          { success: false, message: 'No student found with this Admission Number or Roll Number.' },
          { status: 401 }
        );
      }

      if (studentRef.status === 'Pending') {
        return NextResponse.json(
          {
            success: false,
            isAccessDenied: true,
            isPendingApproval: true,
            message: 'Permission Denied: Your account is pending Super Admin approval. You do not have permission to log in until the Super Admin grants you login access.'
          },
          { status: 403 }
        );
      }
      if (studentRef.status === 'Rejected') {
        return NextResponse.json(
          {
            success: false,
            isAccessDenied: true,
            isRejected: true,
            message: 'Access Declined: Your signup request was rejected by the Super Admin.'
          },
          { status: 403 }
        );
      }
      if (studentRef.status === 'Inactive' || studentRef.loginEnabled === false) {
        return NextResponse.json(
          {
            success: false,
            isAccessDenied: true,
            message: 'Access Denied: Your login access has been disabled by the Super Admin. You cannot open the dashboard.'
          },
          { status: 403 }
        );
      }

      user = await findLinkedUserForStudent(studentRef);

      if (!user || user.passwordSetByUser === false) {
        return NextResponse.json(
          {
            success: false,
            requirePasswordSetup: true,
            identifier: studentRef.admissionNo || studentRef.rollNo || rawIdentifier,
            studentName: getStudentDisplayName(studentRef),
            admissionNo: studentRef.admissionNo || '',
            rollNo: studentRef.rollNo || '',
            message: 'First-time login: Please create your password to activate your student account.'
          },
          { status: 409 }
        );
      }

      if (!password) {
        return NextResponse.json(
          { success: false, message: 'Please enter your password.' },
          { status: 400 }
        );
      }
    } else {
      // ── STAFF / TEACHER / ADMIN LOGIN (Email + Password) ──
      if (!password) {
        return NextResponse.json(
          { success: false, message: 'Please provide email and password.' },
          { status: 400 }
        );
      }

      user = await User.findOne({
        $or: [
          { email: cleanLower },
          { username: cleanLower }
        ]
      }).select('+password');

      // Block Student accounts from logging in via Email / Staff mode
      if (user && user.role === 'Student') {
        return NextResponse.json(
          {
            success: false,
            requireStudentMode: true,
            message: 'Students must log in using the Student tab with their Admission Number or Roll Number (not email).'
          },
          { status: 400 }
        );
      }

      // If not found and caller did not explicitly pick staff mode & didn't enter an email,
      // check if this is a Student using Admission No or Roll No
      if (!user && !isExplicitStaff && !rawIdentifier.includes('@')) {
        studentRef = await findStudentByIdentifier(rawIdentifier);
        if (studentRef) {
          user = await findLinkedUserForStudent(studentRef);
          if (!user || user.passwordSetByUser === false) {
            return NextResponse.json(
              {
                success: false,
                requirePasswordSetup: true,
                identifier: studentRef.admissionNo || studentRef.rollNo || rawIdentifier,
                studentName: getStudentDisplayName(studentRef),
                admissionNo: studentRef.admissionNo || '',
                rollNo: studentRef.rollNo || '',
                message: 'First-time login: Please create your password to activate your student account.'
              },
              { status: 409 }
            );
          }
        }
      }
    }

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'User not found. Please check your credentials or register first.' },
        { status: 401 }
      );
    }

    // Verify password
    const isMatch = await bcrypt.compare(String(password).trim(), user.password);
    if (!isMatch) {
      return NextResponse.json(
        { success: false, message: 'Incorrect password.' },
        { status: 401 }
      );
    }

    // Check pending / rejected approval
    if (user.approvalStatus === 'pending' || user.status === 'Pending') {
      return NextResponse.json(
        {
          success: false,
          isAccessDenied: true,
          isPendingApproval: true,
          message: 'Permission Denied: Your account is pending Super Admin approval. You do not have permission to log in until the Super Admin grants you login access.'
        },
        { status: 403 }
      );
    }

    if (user.approvalStatus === 'rejected' || user.status === 'Rejected') {
      return NextResponse.json(
        {
          success: false,
          isAccessDenied: true,
          isRejected: true,
          message: user.rejectionReason
            ? `Access Declined: Your signup request was rejected by the Super Admin (${user.rejectionReason}).`
            : 'Access Declined: Your signup request was rejected by the Super Admin.'
        },
        { status: 403 }
      );
    }

    // Check account status and login permission (User, Staff, and Student models)
    let isLoginBlocked = user.status !== 'Active' || user.loginEnabled === false;

    if (!isLoginBlocked && user.role === 'Student') {
      const studentId = user.referenceId || studentRef?._id;
      if (studentId) {
        const studentDoc = studentRef || await Student.findById(studentId).select('status loginEnabled').lean();
        if (studentDoc && (studentDoc.status === 'Inactive' || studentDoc.loginEnabled === false)) {
          isLoginBlocked = true;
        }
      }
    }

    if (!isLoginBlocked && (user.role === 'Teacher' || user.role === 'Staff' || user.role === 'Admin') && user.email) {
      const staffDoc = await Staff.findOne({ email: user.email.toLowerCase() }).select('status loginEnabled').lean();
      if (staffDoc && (staffDoc.status === 'Inactive' || staffDoc.loginEnabled === false)) {
        isLoginBlocked = true;
      }
    }

    if (isLoginBlocked) {
      return NextResponse.json(
        {
          success: false,
          isAccessDenied: true,
          message: 'Access Denied: Your login access has been disabled by the Super Admin. You cannot open the dashboard.'
        },
        { status: 403 }
      );
    }

    // Generate JWT token
    const token = signToken(
      { id: user._id, role: user.role },
      { expiresIn: '1d' }
    );

    // Update lastLogin (best-effort)
    User.findByIdAndUpdate(user._id, { $set: { lastLogin: new Date() } }).catch(() => null);

    // Fetch role-specific profile data
    let profileData = {};
    try {
      if (user.role === 'Teacher' && user.referenceId) {
        const teacher = await Teacher.findById(user.referenceId);
        if (teacher) {
          profileData = {
            assignedClass: teacher.assignedClass || '',
            assignedSection: teacher.assignedSection || '',
            subjects: teacher.subjects || []
          };
        }
      } else if (user.role === 'Student') {
        const student = studentRef || (user.referenceId ? await Student.findById(user.referenceId).lean() : null);
        if (student) {
          profileData = {
            className: student.className || '',
            section: student.section || '',
            admissionNo: student.admissionNo || user.admissionNo || '',
            rollNo: student.rollNo || user.rollNo || '',
            subjects: student.subjects || [],
            referenceId: student._id
          };
        }
      }
    } catch (profileErr) {
      console.error('Profile fetch error:', profileErr);
    }

    const response = NextResponse.json({
      success: true,
      message: 'Login successful!',
      data: {
        _id: user._id,
        fullName: user.fullName || user.username,
        name: user.fullName || user.username,
        username: user.username,
        email: user.email,
        role: user.role,
        avatar: user.avatar || '',
        canDelete: user.email?.toLowerCase() !== 'pakroyalcollege@gmail.com' && user.canDelete !== false,
        referenceId: profileData.referenceId || user.referenceId || null,
        admissionNo: profileData.admissionNo || user.admissionNo || '',
        rollNo: profileData.rollNo || user.rollNo || '',
        ...profileData
      },
      token
    }, { status: 200 });

    response.cookies.set('token', token, {
      path: '/',
      maxAge: 86400,
      sameSite: 'lax'
    });

    return response;

  } catch (error) {
    console.error('Next.js API Login Error:', error);

    const isDbOrNetworkIssue =
      error.message?.includes('SSL') ||
      error.message?.includes('tlsv1 alert') ||
      error.message?.includes('buffering timed out') ||
      error.message?.includes('Mongo') ||
      error.message?.includes('ServerSelectionError') ||
      error.message?.includes('ECONNREFUSED') ||
      error.message?.includes('ECONNRESET') ||
      error.message?.includes('ETIMEDOUT') ||
      error.name === 'MongooseServerSelectionError';

    if (isDbOrNetworkIssue) {
      return NextResponse.json(
        {
          success: false,
          isMaintenance: true,
          errorType: 'DATABASE_MAINTENANCE',
          message: 'Database is currently performing a brief cloud synchronization. Please wait a moment and try again.'
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { success: false, message: error.message || 'Login failed. Please verify your credentials.' },
      { status: 500 }
    );
  }
}
