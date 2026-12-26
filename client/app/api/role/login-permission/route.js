import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { User, Staff, Student, Teacher, Notification } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';
import { evaluateUserAccess } from '@/lib/authHelpers';

export const dynamic = 'force-dynamic';

const PROTECTED_EMAILS = new Set([
  'super@gmail.com',
  'jafferi2008@gmail.com',
  'blankslate022@gmail.com',
  'pakroyalcollege@gmail.com'
]);

const escapeRegex = (val = '') => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function isProtectedUser(userDoc, actingUserId) {
  if (!userDoc) return false;
  const email = String(userDoc.email || '').trim().toLowerCase();
  if (PROTECTED_EMAILS.has(email)) return true;
  if (actingUserId && String(userDoc._id) === String(actingUserId)) return true;
  return false;
}

function buildLinkedQuery(userDoc) {
  const email = String(userDoc.email || '').trim().toLowerCase();
  const clauses = [{ user: userDoc._id }];
  if (userDoc.referenceId && mongoose.Types.ObjectId.isValid(String(userDoc.referenceId))) {
    clauses.push({ _id: userDoc.referenceId });
  }
  if (email) {
    clauses.push({ email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' } });
  }
  return { $or: clauses };
}

async function syncLinkedMemberAccess(userDoc, { status, loginEnabled }) {
  const query = buildLinkedQuery(userDoc);
  const update = { $set: { status, loginEnabled } };
  await Promise.all([
    Student.updateMany(query, update).catch(() => null),
    Staff.updateMany(query, update).catch(() => null),
    Teacher.updateMany(query, update).catch(() => null)
  ]);
}

async function markSignupNotificationsRead(userDoc) {
  const clauses = [{ 'metadata.userId': String(userDoc._id) }];
  if (userDoc.email) {
    clauses.push({ message: { $regex: escapeRegex(userDoc.email), $options: 'i' } });
  }
  if (userDoc.fullName) {
    clauses.push({ message: { $regex: escapeRegex(userDoc.fullName), $options: 'i' } });
  }
  await Notification.updateMany(
    { type: 'Registration', $or: clauses },
    { $set: { isRead: true } }
  ).catch(() => null);
}

const hasStringExpr = (field) => ({
  $cond: {
    if: { $eq: [{ $type: field }, 'string'] },
    then: { $gt: [{ $strLenBytes: field }, 0] },
    else: false
  }
});

const safePhotoUrlExpr = (field) => ({
  $cond: {
    if: { $eq: [{ $type: field }, 'string'] },
    then: {
      $cond: {
        if: {
          $or: [
            { $eq: [{ $substrCP: [field, 0, 8] }, 'https://'] },
            { $eq: [{ $substrCP: [field, 0, 7] }, 'http://'] },
            { $eq: [{ $substrCP: [field, 0, 1] }, '/'] }
          ]
        },
        then: field,
        else: null
      }
    },
    else: null
  }
});

function resolveMemberPhoto({ hasPhoto = false, photoUrl = null, typePrefix = null, docId = null }) {
  if (photoUrl) return photoUrl;
  if (hasPhoto && typePrefix && docId) return `/api/${typePrefix}/${docId}/photo`;
  return null;
}

const sortNewestFirst = (list = []) =>
  [...list].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

export async function GET(req) {
  try {
    const { user: authUser, error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin']
    });
    if (authError) return authError;

    await connectDB();

    // Project lightweight metadata + photo existence booleans before sorting so MongoDB never
    // sorts multi-megabyte base64 photos in memory and Vercel responses stay compact.
    const [rawUsers, rawStaffList, rawStudentList, rawTeacherList] = await Promise.all([
      User.aggregate([
        {
          $project: {
            fullName: 1,
            username: 1,
            email: 1,
            phone: 1,
            role: 1,
            signupRoleRequested: 1,
            department: 1,
            designation: 1,
            referenceId: 1,
            status: 1,
            approvalStatus: 1,
            loginEnabled: 1,
            rejectionReason: 1,
            createdAt: 1,
            lastLogin: 1,
            hasAvatar: hasStringExpr('$avatar'),
            avatarUrl: safePhotoUrlExpr('$avatar')
          }
        }
      ]),
      Staff.aggregate([
        {
          $project: {
            user: 1,
            firstName: 1,
            lastName: 1,
            name: 1,
            email: 1,
            role: 1,
            department: 1,
            designation: 1,
            staffNo: 1,
            phone: 1,
            mobile: 1,
            status: 1,
            loginEnabled: 1,
            createdAt: 1,
            hasStaffPhoto: hasStringExpr('$staffPhoto'),
            hasPlainPhoto: hasStringExpr('$photo'),
            staffPhotoUrl: safePhotoUrlExpr('$staffPhoto'),
            plainPhotoUrl: safePhotoUrlExpr('$photo')
          }
        }
      ]),
      Student.aggregate([
        {
          $project: {
            user: 1,
            firstName: 1,
            lastName: 1,
            name: 1,
            fullName: 1,
            studentName: 1,
            email: 1,
            admissionNo: 1,
            rollNo: 1,
            className: 1,
            section: 1,
            phone: 1,
            status: 1,
            loginEnabled: 1,
            createdAt: 1,
            hasStudentPhoto: hasStringExpr('$studentPhoto'),
            hasPlainPhoto: hasStringExpr('$photo'),
            studentPhotoUrl: safePhotoUrlExpr('$studentPhoto'),
            plainPhotoUrl: safePhotoUrlExpr('$photo')
          }
        }
      ]),
      Teacher.aggregate([
        {
          $project: {
            user: 1,
            firstName: 1,
            lastName: 1,
            email: 1,
            phone: 1,
            designation: 1,
            department: 1,
            status: 1,
            loginEnabled: 1,
            createdAt: 1,
            avatarUrl: safePhotoUrlExpr('$avatar'),
            plainPhotoUrl: safePhotoUrlExpr('$photo')
          }
        }
      ])
    ]);

    const users = sortNewestFirst(rawUsers);
    const staffList = sortNewestFirst(rawStaffList).slice(0, 500);
    const studentList = sortNewestFirst(rawStudentList).slice(0, 500);
    const teacherList = sortNewestFirst(rawTeacherList).slice(0, 500);

    const staffByUserId = new Map();
    const staffByEmail = new Map();
    const matchedStaffIds = new Set();
    for (const s of staffList) {
      if (s.user) staffByUserId.set(String(s.user), s);
      if (s.email) staffByEmail.set(s.email.trim().toLowerCase(), s);
    }

    const studentByUserId = new Map();
    const studentByEmail = new Map();
    const matchedStudentIds = new Set();
    for (const st of studentList) {
      if (st.user) studentByUserId.set(String(st.user), st);
      if (st.email) studentByEmail.set(st.email.trim().toLowerCase(), st);
    }

    const teacherByUserId = new Map();
    const teacherByEmail = new Map();
    for (const t of teacherList) {
      if (t.user) teacherByUserId.set(String(t.user), t);
      if (t.email) teacherByEmail.set(t.email.trim().toLowerCase(), t);
    }

    const combined = [];

    for (const u of users) {
      const uid = String(u._id);
      const emailLower = String(u.email || '').trim().toLowerCase();

      const staffDoc =
        staffByUserId.get(uid) ||
        (u.referenceId ? staffList.find((s) => String(s._id) === String(u.referenceId)) : null) ||
        (emailLower ? staffByEmail.get(emailLower) : null);

      const studentDoc =
        studentByUserId.get(uid) ||
        (u.referenceId ? studentList.find((st) => String(st._id) === String(u.referenceId)) : null) ||
        (emailLower ? studentByEmail.get(emailLower) : null);

      const teacherDoc =
        teacherByUserId.get(uid) ||
        (u.referenceId ? teacherList.find((t) => String(t._id) === String(u.referenceId)) : null) ||
        (emailLower ? teacherByEmail.get(emailLower) : null);

      if (staffDoc) matchedStaffIds.add(String(staffDoc._id));
      if (studentDoc) matchedStudentIds.add(String(studentDoc._id));

      const linkedDoc = u.role === 'Student' ? studentDoc : staffDoc || teacherDoc;
      const access = evaluateUserAccess(u, linkedDoc);

      const approvalStatus = access.isPendingApproval
        ? 'pending'
        : access.isRejected
        ? 'rejected'
        : u.approvalStatus || 'approved';

      const displayName =
        u.fullName ||
        `${staffDoc?.firstName || ''} ${staffDoc?.lastName || ''}`.trim() ||
        `${studentDoc?.firstName || ''} ${studentDoc?.lastName || ''}`.trim() ||
        `${teacherDoc?.firstName || ''} ${teacherDoc?.lastName || ''}`.trim() ||
        u.username ||
        'User Account';

      const photoUrl =
        u.avatarUrl ||
        staffDoc?.staffPhotoUrl ||
        staffDoc?.plainPhotoUrl ||
        studentDoc?.studentPhotoUrl ||
        studentDoc?.plainPhotoUrl ||
        teacherDoc?.avatarUrl ||
        teacherDoc?.plainPhotoUrl ||
        null;

      const hasStudentPhoto = Boolean(studentDoc && (studentDoc.hasStudentPhoto || studentDoc.hasPlainPhoto));
      const hasStaffPhoto = Boolean(staffDoc && (staffDoc.hasStaffPhoto || staffDoc.hasPlainPhoto || u.hasAvatar));

      const photo = resolveMemberPhoto({
        photoUrl,
        hasPhoto: hasStudentPhoto || hasStaffPhoto,
        typePrefix: hasStudentPhoto ? 'student' : hasStaffPhoto ? 'staff' : null,
        docId: hasStudentPhoto ? studentDoc._id : hasStaffPhoto ? staffDoc._id : null
      });

      combined.push({
        _id: uid,
        targetType: 'user',
        userId: uid,
        name: displayName,
        fullName: displayName,
        email: u.email || '',
        phone: u.phone || staffDoc?.mobile || staffDoc?.phone || studentDoc?.phone || teacherDoc?.phone || '',
        role: u.role || u.signupRoleRequested || 'Student',
        department:
          staffDoc?.department ||
          teacherDoc?.department ||
          u.department ||
          (studentDoc
            ? `${studentDoc.className || 'Student'}${studentDoc.section ? ` (${studentDoc.section})` : ''}`
            : u.designation || 'Registered User'),
        secondaryId: studentDoc?.admissionNo || staffDoc?.staffNo || u.username || '',
        photo,
        status: u.status || (access.allowed ? 'Active' : 'Inactive'),
        approvalStatus,
        loginEnabled: access.allowed,
        rejectionReason: u.rejectionReason || '',
        isProtected: isProtectedUser(u, authUser._id),
        type: u.role === 'Student' ? 'student' : 'staff',
        createdAt: u.createdAt,
        lastLogin: u.lastLogin || null
      });
    }

    // Include legacy Staff records without a corresponding User account
    for (const s of staffList) {
      const sid = String(s._id);
      if (matchedStaffIds.has(sid)) continue;
      const loginEnabled = s.status !== 'Inactive' && s.status !== 'Pending' && s.status !== 'Rejected' && s.loginEnabled !== false;
      combined.push({
        _id: `staff_${sid}`,
        targetId: sid,
        targetType: 'staff',
        name: `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.name || 'Staff Member',
        email: s.email || '',
        phone: s.mobile || s.phone || '',
        role: s.role || 'Staff',
        department: s.department || s.designation || 'Staff',
        secondaryId: s.staffNo || '',
        photo: resolveMemberPhoto({
          photoUrl: s.staffPhotoUrl || s.plainPhotoUrl || null,
          hasPhoto: Boolean(s.hasStaffPhoto || s.hasPlainPhoto),
          typePrefix: 'staff',
          docId: sid
        }),
        status: s.status || (loginEnabled ? 'Active' : 'Inactive'),
        approvalStatus: s.status === 'Pending' ? 'pending' : s.status === 'Rejected' ? 'rejected' : 'approved',
        loginEnabled,
        rejectionReason: '',
        isProtected: false,
        type: 'staff',
        createdAt: s.createdAt,
        lastLogin: null
      });
    }

    // Include legacy Student records without a corresponding User account
    for (const st of studentList) {
      const stId = String(st._id);
      if (matchedStudentIds.has(stId)) continue;
      const loginEnabled = st.status !== 'Inactive' && st.status !== 'Pending' && st.status !== 'Rejected' && st.loginEnabled !== false;
      combined.push({
        _id: `student_${stId}`,
        targetId: stId,
        targetType: 'student',
        name: st.studentName || st.fullName || `${st.firstName || ''} ${st.lastName || ''}`.trim() || 'Student',
        email: st.email || '',
        phone: st.phone || '',
        role: 'Student',
        department: `${st.className || 'Class'}${st.section ? ` (${st.section})` : ''}`,
        secondaryId: st.admissionNo || st.rollNo || '',
        photo: resolveMemberPhoto({
          photoUrl: st.studentPhotoUrl || st.plainPhotoUrl || null,
          hasPhoto: Boolean(st.hasStudentPhoto || st.hasPlainPhoto),
          typePrefix: 'student',
          docId: stId
        }),
        status: st.status || (loginEnabled ? 'Active' : 'Inactive'),
        approvalStatus: st.status === 'Pending' ? 'pending' : st.status === 'Rejected' ? 'rejected' : 'approved',
        loginEnabled,
        rejectionReason: '',
        isProtected: false,
        type: 'student',
        createdAt: st.createdAt,
        lastLogin: null
      });
    }

    // Sort pending approvals first, then newest accounts
    const rank = { pending: 0, rejected: 1, approved: 2 };
    combined.sort((a, b) => {
      const rDiff = (rank[a.approvalStatus] ?? 2) - (rank[b.approvalStatus] ?? 2);
      if (rDiff !== 0) return rDiff;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    const counts = {
      total: combined.length,
      pending: combined.filter((m) => m.approvalStatus === 'pending').length,
      active: combined.filter((m) => m.loginEnabled && m.approvalStatus === 'approved').length,
      inactive: combined.filter((m) => !m.loginEnabled && m.approvalStatus === 'approved').length,
      rejected: combined.filter((m) => m.approvalStatus === 'rejected').length
    };

    return NextResponse.json({
      success: true,
      data: combined,
      counts
    });
  } catch (error) {
    console.error('API /role/login-permission GET error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to load login permissions' },
      { status: 500 }
    );
  }
}

async function applyPermissionAction({ rawId, action, loginEnabled, rejectionReason, actingUserId }) {
  const idStr = String(rawId || '');
  if (!idStr) return { skipped: true, reason: 'Missing ID' };

  if (idStr.startsWith('staff_')) {
    const staffId = idStr.replace(/^staff_/, '');
    if (!mongoose.Types.ObjectId.isValid(staffId)) return { skipped: true, reason: 'Invalid staff ID' };
    const enable = action === 'approve' || action === 'bulk_approve' || action === 'bulk_enable' || Boolean(loginEnabled);
    const nextStatus = action === 'reject' ? 'Rejected' : enable ? 'Active' : 'Inactive';
    const updated = await Staff.findByIdAndUpdate(
      staffId,
      { $set: { status: nextStatus, loginEnabled: enable } },
      { new: true }
    );
    return { updated: Boolean(updated), loginEnabled: enable, status: nextStatus };
  }

  if (idStr.startsWith('student_')) {
    const studentId = idStr.replace(/^student_/, '');
    if (!mongoose.Types.ObjectId.isValid(studentId)) return { skipped: true, reason: 'Invalid student ID' };
    const enable = action === 'approve' || action === 'bulk_approve' || action === 'bulk_enable' || Boolean(loginEnabled);
    const nextStatus = action === 'reject' ? 'Rejected' : enable ? 'Active' : 'Inactive';
    const updated = await Student.findByIdAndUpdate(
      studentId,
      { $set: { status: nextStatus, loginEnabled: enable } },
      { new: true }
    );
    return { updated: Boolean(updated), loginEnabled: enable, status: nextStatus };
  }

  if (!mongoose.Types.ObjectId.isValid(idStr)) {
    return { skipped: true, reason: 'Invalid user ID' };
  }

  const targetUser = await User.findById(idStr).select('-password');
  if (!targetUser) return { skipped: true, reason: 'User not found' };

  if (isProtectedUser(targetUser, actingUserId) && (action === 'reject' || action === 'bulk_disable' || loginEnabled === false)) {
    return { skipped: true, protected: true, reason: 'Primary Super Admin access cannot be revoked.' };
  }

  let nextStatus = targetUser.status;
  let nextApprovalStatus = targetUser.approvalStatus || 'approved';
  let nextLoginEnabled = Boolean(targetUser.loginEnabled);
  let nextRejectionReason = targetUser.rejectionReason || '';

  if (action === 'approve' || action === 'bulk_approve') {
    nextStatus = 'Active';
    nextApprovalStatus = 'approved';
    nextLoginEnabled = true;
    nextRejectionReason = '';
  } else if (action === 'reject') {
    nextStatus = 'Rejected';
    nextApprovalStatus = 'rejected';
    nextLoginEnabled = false;
    nextRejectionReason = String(rejectionReason || 'Rejected by Super Admin').trim();
  } else {
    const enable = action === 'bulk_enable' ? true : action === 'bulk_disable' ? false : Boolean(loginEnabled);
    nextLoginEnabled = enable;
    if (enable) {
      nextStatus = 'Active';
      nextApprovalStatus = 'approved';
      nextRejectionReason = '';
    } else {
      nextStatus = targetUser.approvalStatus === 'rejected' ? 'Rejected' : 'Inactive';
      if (targetUser.approvalStatus === 'pending') {
        nextApprovalStatus = 'rejected';
        nextStatus = 'Rejected';
      }
    }
  }

  targetUser.status = nextStatus;
  targetUser.approvalStatus = nextApprovalStatus;
  targetUser.loginEnabled = nextLoginEnabled;
  targetUser.rejectionReason = nextRejectionReason;
  if (nextApprovalStatus === 'approved' && nextLoginEnabled) {
    targetUser.approvedBy = actingUserId;
    targetUser.approvedAt = new Date();
  }

  await targetUser.save({ validateBeforeSave: false });
  await syncLinkedMemberAccess(targetUser, { status: nextStatus, loginEnabled: nextLoginEnabled });
  await markSignupNotificationsRead(targetUser);

  if (action === 'approve' || action === 'bulk_approve' || action === 'reject') {
    await Notification.create({
      title: nextLoginEnabled ? 'Login Access Approved' : 'Signup Request Declined',
      message: nextLoginEnabled
        ? `Your ${targetUser.role} account has been approved by the Super Admin. You can now sign in to the portal.`
        : `Your ${targetUser.role} signup request was declined.${nextRejectionReason ? ` (${nextRejectionReason})` : ''}`,
      type: 'Login',
      audience: targetUser.role || 'All',
      recipientId: targetUser._id,
      isRead: false
    }).catch(() => null);
  }

  return {
    updated: true,
    loginEnabled: nextLoginEnabled,
    status: nextStatus,
    approvalStatus: nextApprovalStatus
  };
}

export async function PUT(req) {
  try {
    const { user: authUser, error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin']
    });
    if (authError) return authError;

    await connectDB();
    const body = await req.json();
    const { id, ids, action = 'toggle', loginEnabled, rejectionReason } = body || {};

    const targetIds = Array.isArray(ids) && ids.length > 0 ? ids : id ? [id] : [];
    if (targetIds.length === 0) {
      return NextResponse.json(
        { success: false, message: 'No member ID provided.' },
        { status: 400 }
      );
    }

    const results = [];
    for (const rawId of targetIds) {
      const outcome = await applyPermissionAction({
        rawId,
        action,
        loginEnabled,
        rejectionReason,
        actingUserId: authUser._id
      });
      results.push({ id: rawId, ...outcome });
    }

    const updatedCount = results.filter((r) => r.updated).length;
    const protectedHit = results.find((r) => r.protected);

    if (updatedCount === 0 && protectedHit) {
      return NextResponse.json(
        { success: false, message: protectedHit.reason },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message:
        action === 'approve' || action === 'bulk_approve'
          ? `Approved login access for ${updatedCount} account(s).`
          : action === 'reject'
          ? 'Signup request rejected.'
          : `Updated login permission for ${updatedCount} account(s).`,
      updatedCount,
      results
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to update login permission' },
      { status: 500 }
    );
  }
}
