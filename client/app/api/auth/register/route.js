import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { User, Student, Staff, Teacher, AccountantInvitation, Notification } from '@/lib/models';
import { signToken } from '@/lib/jwt-secret';
import { extractYear, generateAdmissionNumber, generateRollNumber } from '@/lib/admissionSequence.service';

export async function POST(req) {
  try {
    await connectDB();

    const body = await req.json();
    const {
      username,
      email,
      password,
      role,
      fullName,
      address,
      fatherName,
      phone,
      dob,
      joiningDate,
      studentClass,
      section,
      cnic,
      picture,
      employeeId,
      schoolName,
      invitationCode,
      // Teacher specific
      assignedClass,
      assignedSection,
      teacherSubjects,
      // Student specific
      studentSubjects,
      // New fields – University affiliation & session
      universityName,
      affiliationStart,
      affiliationEnd,
      sessionStartYear,
      sessionEndYear
    } = body;

    const finalRole = role || 'Student';

    if (!password) {
      return NextResponse.json(
        { success: false, message: 'Password is required.' },
        { status: 400 }
      );
    }

    if (finalRole !== 'Student' && !email) {
      return NextResponse.json(
        { success: false, message: 'Email and password are required.' },
        { status: 400 }
      );
    }

    let cleanEmail = String(email || '').trim().toLowerCase();
    const escapeRegex = (val = '') => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Check if user already exists (only when an explicit email is provided)
    if (cleanEmail) {
      const existingUser = await User.findOne({ email: cleanEmail }).select('_id').lean();
      if (existingUser) {
        return NextResponse.json(
          { success: false, message: 'User already exists with this email address.' },
          { status: 400 }
        );
      }
    }

    if (username && String(username).trim()) {
      const existingUsername = await User.findOne({
        username: { $regex: `^${escapeRegex(String(username).trim())}$`, $options: 'i' }
      }).select('_id').lean();
      if (existingUsername) {
        return NextResponse.json(
          { success: false, message: 'Username is already taken. Please choose another username.' },
          { status: 400 }
        );
      }
    }

    // Generate sequential institutional Admission No & Roll No for self-registering students
    let generatedAdmNo = '';
    let generatedRollNo = '';
    if (finalRole === 'Student') {
      const targetYear = extractYear(joiningDate || new Date());
      const [admRes, rollRes] = await Promise.all([
        generateAdmissionNumber(targetYear),
        generateRollNumber(targetYear)
      ]);
      generatedAdmNo = admRes.admissionNumber;
      generatedRollNo = rollRes.rollNumber;
      if (!cleanEmail) {
        cleanEmail = `${generatedAdmNo.toLowerCase()}@student.stoofi.local`;
      }
    }

    // Enforce single active Super Admin
    if (finalRole === 'Super Admin') {
      const existingSuperAdmin = await User.findOne({
        role: 'Super Admin',
        approvalStatus: { $ne: 'rejected' },
        status: { $ne: 'Rejected' }
      }).select('_id').lean();
      if (existingSuperAdmin) {
        return NextResponse.json(
          { success: false, message: 'Super Admin is already registered. Only one Super Admin account is allowed.' },
          { status: 400 }
        );
      }
    }

    // Enforce single active Admin
    if (finalRole === 'Admin') {
      const existingAdmin = await User.findOne({
        role: 'Admin',
        approvalStatus: { $ne: 'rejected' },
        status: { $ne: 'Rejected' }
      }).select('_id').lean();
      if (existingAdmin) {
        return NextResponse.json(
          { success: false, message: 'Admin is already registered. Only one Admin account is allowed.' },
          { status: 400 }
        );
      }
    }

    // Accountant & Teacher Security Workflow (Invitation code or Admin approval required)
    let accountStatus = 'Active';
    let validInvitation = null;

    if (finalRole === 'Accountant') {
      if (invitationCode && invitationCode.trim()) {
        const cleanCode = invitationCode.trim();
        // Check database invitation or default system passkey
        validInvitation = await AccountantInvitation.findOne({
          code: cleanCode,
          isUsed: false
        });

        if (!validInvitation && cleanCode !== 'STOOFI-ACC-2026') {
          return NextResponse.json(
            { success: false, message: 'Invalid or already used Accountant Invitation Code. Please contact School Admin.' },
            { status: 400 }
          );
        }
        accountStatus = 'Active';
      } else {
        // Without an authorized invitation code, account is created in Pending status requiring Admin approval
        accountStatus = 'Pending';
      }
    } else if (finalRole === 'Teacher') {
      // Teacher registration requires Super Admin approval before activation
      accountStatus = 'Pending';
    }

    // Map roleModel
    let roleModel = undefined;
    if (finalRole === 'Student') roleModel = 'Student';
    else if (finalRole === 'Teacher') roleModel = 'Teacher';
    else if (finalRole === 'Parent') roleModel = 'Parent';
    else if (['Accountant', 'Librarian', 'Staff', 'Super Admin', 'Admin'].includes(finalRole)) roleModel = 'Staff';

    // Safe unique username
    const nameParts = (fullName || username || '').trim().split(' ');
    const firstName = nameParts[0] || 'User';
    const lastName = nameParts.slice(1).join(' ') || '';
    const uniqueUsername = username || `${firstName}_${Date.now().toString().slice(-4)}`;

    const resolvedFullName = fullName ? fullName.trim() : (username || `${firstName} ${lastName}`).trim();

    // Create User Document
    const superAdminExistsForApproval = await User.exists({
      role: 'Super Admin',
      approvalStatus: { $ne: 'rejected' },
      status: { $ne: 'Rejected' }
    });
    const requiresSuperAdminApproval = !(finalRole === 'Super Admin' && !superAdminExistsForApproval);
    if (requiresSuperAdminApproval) {
      accountStatus = 'Pending';
    }

    const user = await User.create({
      fullName: resolvedFullName,
      username: uniqueUsername,
      email: cleanEmail,
      password,
      passwordSetByUser: true,
      ...(generatedAdmNo ? { admissionNo: generatedAdmNo } : {}),
      ...(generatedRollNo ? { rollNo: generatedRollNo } : {}),
      role: finalRole,
      ...(roleModel ? { roleModel } : {}),
      status: accountStatus,
      approvalStatus: requiresSuperAdminApproval ? 'pending' : 'approved',
      loginEnabled: !requiresSuperAdminApproval && accountStatus === 'Active',
      signupRoleRequested: finalRole,
      avatar: picture || '',
      schoolName: schoolName || 'Main Campus',
      employeeId: employeeId || '',
      // New affiliation fields
      universityAffiliation: {
        universityName: universityName?.trim(),
        affiliationStart: affiliationStart ? new Date(affiliationStart) : undefined,
        affiliationEnd:   affiliationEnd   ? new Date(affiliationEnd)   : undefined
      }
    });

    if (validInvitation) {
      validInvitation.isUsed = true;
      validInvitation.usedBy = user._id;
      await validInvitation.save().catch(() => {});
    }

    let referenceId = null;

    // Save into specific collection
    if (finalRole === 'Student') {
      const cleanSection = String(section || 'A').replace(/^Section\s*/i, '').trim() || 'A';
      const student = await Student.create({
        user: user._id,
        studentName: resolvedFullName,
        name: resolvedFullName,
        fullName: resolvedFullName,
        firstName,
        lastName,
        email: cleanEmail.endsWith('@student.stoofi.local') ? '' : cleanEmail,
        phone: phone || '',
        currentAddress: address || '',
        fatherName: fatherName || '',
        dob: dob || new Date().toISOString().split('T')[0],
        className: studentClass || 'FSC OTT',
        section: cleanSection,
        academicYear: `${new Date().getFullYear()} [Jan-Dec]`,
        admissionNo: generatedAdmNo,
        rollNo: generatedRollNo,
        gender: body.gender || 'Male',
        photo: picture || '',
        studentPhoto: picture || '',
        status: accountStatus,
        loginEnabled: !requiresSuperAdminApproval && accountStatus === 'Active',
        subjects: Array.isArray(studentSubjects) ? studentSubjects : []
      });
      referenceId = student._id;
    } else if (finalRole === 'Teacher') {
      const teacher = await Teacher.create({
        user: user._id,
        firstName,
        lastName,
        email: cleanEmail,
        phone: phone || '',
        joiningDate: joiningDate || Date.now(),
        cnic: cnic || '',
        avatar: picture || '',
        gender: 'Male',
        assignedClass: assignedClass || '',
        assignedSection: assignedSection || '',
        subjects: Array.isArray(teacherSubjects) ? teacherSubjects : [],
        status: accountStatus
      });
      referenceId = teacher._id;

      // Also create linked Staff record so teacher shows up across HR/Staff/Teachers directory
      await Staff.create({
        user: user._id,
        staffNo: employeeId || `TCH-${Date.now().toString().slice(-4)}`,
        firstName,
        lastName,
        email: cleanEmail,
        phone: phone || '',
        role: 'Teacher',
        department: 'Academics',
        designation: 'Teacher',
        cnic: cnic || '',
        joiningDate: joiningDate || Date.now(),
        status: accountStatus
      }).catch(() => {});

      // Create notification for Super Admin
      try {
        const { Notification } = await import('@/lib/models');
        await Notification.create({
          title: `👨‍🏫 New Teacher Registered: ${resolvedFullName}`,
          message: `Teacher "${resolvedFullName}" (${cleanEmail}) has submitted registration and is pending Super Admin approval.`,
          type: 'System',
          audience: 'Super Admin',
          isRead: false
        });
      } catch (e) {
        console.error('Notification creation failed:', e.message);
      }
    } else if (roleModel === 'Staff') {
      const staff = await Staff.create({
        user: user._id,
        staffNo: employeeId || `ACC-${Date.now().toString().slice(-6)}`,
        firstName,
        lastName,
        email: cleanEmail,
        phone: phone || '',
        role: finalRole,
        department: finalRole === 'Accountant' ? 'Accounts & Finance' : 'Administration',
        designation: finalRole === 'Accountant' ? 'Accountant' : finalRole === 'Admin' ? 'Administrator' : 'Staff Member',
        cnic: cnic || '',
        joiningDate: joiningDate || Date.now(),
        photo: picture || '',
        staffPhoto: picture || '',
        status: accountStatus,
        loginEnabled: accountStatus === 'Active'
      });
      referenceId = staff._id;
    }

    if (referenceId) {
      user.referenceId = referenceId;
      await user.save();
    }

    if (accountStatus === 'Pending') {
      // Ensure any linked Student/Staff/Teacher document created during signup is also locked until approved
      const linkedMatch = user.referenceId
        ? { $or: [{ _id: user.referenceId }, { user: user._id }, { email: cleanEmail }] }
        : { $or: [{ user: user._id }, { email: cleanEmail }] };

      await Promise.all([
        Student.updateMany(linkedMatch, { $set: { status: 'Pending', loginEnabled: false } }).catch(() => null),
        Staff.updateMany(linkedMatch, { $set: { status: 'Pending', loginEnabled: false } }).catch(() => null),
        Teacher.updateMany(linkedMatch, { $set: { status: 'Pending', loginEnabled: false } }).catch(() => null)
      ]);

      // Replace any partial teacher-only signup notice and guarantee one actionable Super Admin alert
      const escapedEmail = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedName = resolvedFullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      await Notification.deleteMany({
        type: 'Registration',
        audience: 'Super Admin',
        createdAt: { $gte: new Date(Date.now() - 15000) },
        $or: [
          { message: { $regex: escapedEmail, $options: 'i' } },
          { message: { $regex: escapedName, $options: 'i' } }
        ]
      }).catch(() => null);

      await Notification.create({
        title: 'New Signup Approval Required',
        message: `${resolvedFullName} (${generatedAdmNo ? `Adm: ${generatedAdmNo}, Roll: ${generatedRollNo}` : cleanEmail}) registered as ${finalRole} and needs your approval in Login Permission Access before logging in.`,
        type: 'Registration',
        audience: 'Super Admin',
        isRead: false,
        link: '/dashboard/roles/login-permission?tab=pending',
        metadata: {
          userId: String(user._id),
          fullName: resolvedFullName,
          email: cleanEmail,
          admissionNo: generatedAdmNo || undefined,
          rollNo: generatedRollNo || undefined,
          role: finalRole,
          action: 'signup_approval'
        }
      }).catch(() => null);

      return NextResponse.json({
        success: true,
        requiresApproval: true,
        message: generatedAdmNo
          ? `Registration submitted! Your Admission No is ${generatedAdmNo} and Roll No is ${generatedRollNo}. Your account is pending Super Admin approval. Once approved, sign in using your Admission Number or Roll Number.`
          : `Registration submitted! Your ${finalRole} account is pending Super Admin approval. You will not be able to sign in until the Super Admin grants you login access.`,
        data: {
          _id: user._id,
          fullName: user.fullName,
          email: user.email,
          admissionNo: generatedAdmNo || undefined,
          rollNo: generatedRollNo || undefined,
          role: user.role,
          status: 'Pending',
          approvalStatus: 'pending',
          loginEnabled: false
        }
      }, { status: 201 });
    }

    const token = signToken(
      { id: user._id, role: user.role },
      { expiresIn: '1d' }
    );

    const response = NextResponse.json({
      success: true,
      message: 'Registration successful!',
      data: {
        _id: user._id,
        fullName: user.fullName || user.username,
        name: user.fullName || user.username,
        username: user.username,
        email: user.email,
        admissionNo: generatedAdmNo || undefined,
        rollNo: generatedRollNo || undefined,
        role: user.role,
        avatar: user.avatar
      },
      token
    }, { status: 201 });

    response.cookies.set('token', token, {
      path: '/',
      maxAge: 86400,
      sameSite: 'lax'
    });

    return response;

  } catch (error) {
    console.error('Next.js API Register Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Registration failed.' },
      { status: 500 }
    );
  }
}
