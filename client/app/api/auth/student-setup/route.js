import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Student, User } from '@/lib/models';
import { escapeRegex } from '@/lib/attendanceUtils';

export const dynamic = 'force-dynamic';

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
  });
}

async function findLinkedUserForStudent(student) {
  const orClauses = [{ referenceId: student._id }];
  if (student.user) orClauses.push({ _id: student.user });
  if (student.admissionNo) {
    const admEsc = escapeRegex(student.admissionNo);
    orClauses.push({ admissionNo: { $regex: `^${admEsc}$`, $options: 'i' } });
    orClauses.push({ username: { $regex: `^${admEsc}$`, $options: 'i' } });
  }
  if (student.rollNo) {
    const rollEsc = escapeRegex(student.rollNo);
    orClauses.push({ rollNo: { $regex: `^${rollEsc}$`, $options: 'i' } });
  }
  if (student.email && String(student.email).trim()) {
    orClauses.push({ email: String(student.email).trim().toLowerCase() });
  }
  return User.findOne({ $or: orClauses }).select('+password');
}

function getStudentDisplayName(student) {
  return (
    student.studentName ||
    student.fullName ||
    student.name ||
    `${student.firstName || ''} ${student.lastName || ''}`.trim() ||
    'Student'
  );
}

export async function POST(req) {
  try {
    await connectDB();
    const body = await req.json();
    const { action = 'check', identifier = '', password = '', confirmPassword = '' } = body || {};

    const cleanId = String(identifier || '').trim();
    if (!cleanId) {
      return NextResponse.json(
        { success: false, message: 'Please enter your Admission Number or Roll Number.' },
        { status: 400 }
      );
    }

    if (cleanId.includes('@')) {
      return NextResponse.json(
        { success: false, message: 'Students must use their Admission Number or Roll Number (not email).' },
        { status: 400 }
      );
    }

    const student = await findStudentByIdentifier(cleanId);
    if (!student) {
      return NextResponse.json(
        { success: false, message: 'No student record found with this Admission Number or Roll Number.' },
        { status: 404 }
      );
    }

    if (student.status === 'Pending') {
      return NextResponse.json(
        {
          success: false,
          isAccessDenied: true,
          isPendingApproval: true,
          message: 'Permission Denied: Your student account is pending Super Admin approval.'
        },
        { status: 403 }
      );
    }
    if (student.status === 'Rejected') {
      return NextResponse.json(
        {
          success: false,
          isAccessDenied: true,
          isRejected: true,
          message: 'Access Declined: Your student registration request was rejected by the Super Admin.'
        },
        { status: 403 }
      );
    }
    if (student.status === 'Inactive' || student.loginEnabled === false) {
      return NextResponse.json(
        {
          success: false,
          isAccessDenied: true,
          message: 'Access Denied: Your login access has been disabled by the administrator.'
        },
        { status: 403 }
      );
    }

    const existingUser = await findLinkedUserForStudent(student);
    if (existingUser) {
      if (existingUser.approvalStatus === 'pending' || existingUser.status === 'Pending') {
        return NextResponse.json(
          {
            success: false,
            isAccessDenied: true,
            isPendingApproval: true,
            message: 'Permission Denied: Your student account is pending Super Admin approval.'
          },
          { status: 403 }
        );
      }
      if (existingUser.status === 'Inactive' || existingUser.loginEnabled === false) {
        return NextResponse.json(
          {
            success: false,
            isAccessDenied: true,
            message: 'Access Denied: Your login access has been disabled by the administrator.'
          },
          { status: 403 }
        );
      }
    }

    const needsPasswordSetup = !existingUser || existingUser.passwordSetByUser === false;
    const displayName = getStudentDisplayName(student);
    const preferredIdentifier = student.admissionNo || student.rollNo || cleanId;

    if (action === 'check') {
      if (!needsPasswordSetup) {
        return NextResponse.json(
          {
            success: false,
            alreadyActivated: true,
            identifier: preferredIdentifier,
            message: 'Password is already created for this student account. Please sign in with your Admission Number or Roll Number and password.'
          },
          { status: 409 }
        );
      }

      return NextResponse.json({
        success: true,
        needsPasswordSetup: true,
        student: {
          fullName: displayName,
          admissionNo: student.admissionNo || '',
          rollNo: student.rollNo || '',
          className: student.className || '',
          section: student.section || ''
        },
        identifier: preferredIdentifier
      });
    }

    if (action === 'set-password') {
      if (!needsPasswordSetup) {
        return NextResponse.json(
          {
            success: false,
            alreadyActivated: true,
            message: 'Password is already created for this account. Please sign in normally or contact your administrator to reset it.'
          },
          { status: 409 }
        );
      }

      const cleanPass = String(password || '').trim();
      const cleanConfirm = String(confirmPassword || '').trim();
      if (cleanPass.length < 6) {
        return NextResponse.json(
          { success: false, message: 'Password must be at least 6 characters long.' },
          { status: 400 }
        );
      }
      if (confirmPassword && cleanPass !== cleanConfirm) {
        return NextResponse.json(
          { success: false, message: 'Password and Confirm Password do not match.' },
          { status: 400 }
        );
      }

      if (existingUser) {
        existingUser.password = cleanPass;
        existingUser.passwordSetByUser = true;
        existingUser.admissionNo = student.admissionNo || existingUser.admissionNo || '';
        existingUser.rollNo = student.rollNo || existingUser.rollNo || '';
        existingUser.referenceId = student._id;
        existingUser.roleModel = 'Student';
        await existingUser.save();
        if (!student.user || String(student.user) !== String(existingUser._id)) {
          student.user = existingUser._id;
          await student.save({ validateBeforeSave: false });
        }
      } else {
        const baseUsername = (student.admissionNo || student.rollNo || `stu_${String(student._id).slice(-6)}`)
          .toLowerCase()
          .replace(/[^a-z0-9_.-]/g, '_');
        let finalUsername = baseUsername;
        const usernameTaken = await User.findOne({ username: finalUsername }).select('_id').lean();
        if (usernameTaken) {
          finalUsername = `${baseUsername}_${String(student._id).slice(-4)}`;
        }

        let finalEmail = String(student.email || '').trim().toLowerCase();
        if (!finalEmail || !finalEmail.includes('@')) {
          finalEmail = `${finalUsername}@student.stoofi.local`;
        } else {
          const emailTaken = await User.findOne({ email: finalEmail }).select('_id').lean();
          if (emailTaken) {
            finalEmail = `${finalUsername}@student.stoofi.local`;
          }
        }

        const newUser = await User.create({
          username: finalUsername,
          email: finalEmail,
          password: cleanPass,
          passwordSetByUser: true,
          fullName: displayName,
          role: 'Student',
          status: 'Active',
          approvalStatus: 'approved',
          loginEnabled: true,
          referenceId: student._id,
          roleModel: 'Student',
          admissionNo: student.admissionNo || '',
          rollNo: student.rollNo || '',
          avatar: student.photo || student.studentPhoto || ''
        });

        student.user = newUser._id;
        await student.save({ validateBeforeSave: false });
      }

      return NextResponse.json({
        success: true,
        identifier: preferredIdentifier,
        admissionNo: student.admissionNo || '',
        rollNo: student.rollNo || '',
        message: 'Password created successfully! Please sign in now using your Admission Number or Roll Number and new password.'
      });
    }

    return NextResponse.json({ success: false, message: 'Invalid action.' }, { status: 400 });
  } catch (error) {
    console.error('API /auth/student-setup error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to process student password setup.' },
      { status: 500 }
    );
  }
}
