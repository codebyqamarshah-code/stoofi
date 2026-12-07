import { User, Student, Staff, Teacher } from '@/lib/models';

const STAFF_ROLES = ['Teacher', 'Staff', 'Admin', 'Super Admin', 'Accountant', 'Librarian'];

/**
 * Evaluates whether a user account has active Super Admin approval and login permission.
 * Preserves seamless access for pre-existing legacy accounts whose approvalStatus/loginEnabled may be unset.
 */
export function evaluateUserAccess(user, linkedRecord = null) {
  if (!user) {
    return {
      allowed: false,
      reason: 'disabled',
      isPendingApproval: false,
      isRejected: false,
      statusCode: 403,
      message: 'Access Denied: Account record not found.'
    };
  }

  if (user.approvalStatus === 'pending' || user.status === 'Pending') {
    return {
      allowed: false,
      reason: 'pending',
      isPendingApproval: true,
      isRejected: false,
      statusCode: 403,
      message: 'Permission Denied: Your account is pending Super Admin approval. You do not have login access until the Super Admin approves your account.'
    };
  }

  if (user.approvalStatus === 'rejected' || user.status === 'Rejected') {
    const reasonSuffix = user.rejectionReason ? ` Reason: ${user.rejectionReason}` : '';
    return {
      allowed: false,
      reason: 'rejected',
      isPendingApproval: false,
      isRejected: true,
      statusCode: 403,
      message: `Access Declined: Your registration request was rejected by the Super Admin.${reasonSuffix}`
    };
  }

  const userDisabled = user.status === 'Inactive' || user.loginEnabled === false;
  const linkedDisabled = Boolean(linkedRecord && (linkedRecord.status === 'Inactive' || linkedRecord.loginEnabled === false));

  if (userDisabled || linkedDisabled) {
    return {
      allowed: false,
      reason: 'disabled',
      isPendingApproval: false,
      isRejected: false,
      statusCode: 403,
      message: 'Access Denied: Your login permission has been disabled by the administrator. Please contact your Super Admin.'
    };
  }

  if (user.status !== 'Active' && user.status !== undefined) {
    return {
      allowed: false,
      reason: 'disabled',
      isPendingApproval: false,
      isRejected: false,
      statusCode: 403,
      message: 'Access Denied: Your account is currently inactive. Please contact your Super Admin.'
    };
  }

  return {
    allowed: true,
    reason: 'ok',
    isPendingApproval: false,
    isRejected: false,
    statusCode: 200,
    message: 'OK'
  };
}

/**
 * Builds role- and user-aware Notification query filter matching backend behavior.
 */
export function buildNotificationFilter(role = 'Student', userId = null) {
  const normalizedRole = String(role || 'Student').trim() || 'Student';
  const broadcastFilter = {
    audience: { $in: [normalizedRole, 'All'] },
    $or: [{ recipientId: null }, { recipientId: { $exists: false } }]
  };

  if (userId) {
    return {
      $or: [
        { recipientId: userId },
        broadcastFilter
      ]
    };
  }
  return broadcastFilter;
}

const DIRECT_USER_FIELDS = [
  'fullName', 'gender', 'maritalStatus', 'fatherName', 'motherName',
  'qualifications', 'drivingLicense', 'permanentAddress', 'city',
  'bloodGroup', 'religion', 'caste', 'cnic', 'bForm', 'rollNo',
  'designation', 'department', 'bankName', 'accountName',
  'bankAccountNumber', 'branchName', 'facebookUrl', 'twitterUrl',
  'linkedinUrl', 'instagramUrl', 'fatherPhone', 'fatherOccupation',
  'fatherCnic', 'motherPhone', 'guardianName', 'guardianRelation',
  'guardianPhone', 'guardianAddress', 'academicYear', 'admissionDate',
  'previousSchool', 'previousClassCovered', 'avatar', 'basicSalary',
  'epfNo', 'contractType'
];

/**
 * Updates User profile fields and propagates linked profile fields to Student / Staff / Teacher.
 */
export async function applyUserProfileUpdate(userId, body = {}) {
  const user = await User.findById(userId).select('-password');
  if (!user) return null;

  for (const key of DIRECT_USER_FIELDS) {
    if (body[key] !== undefined) user[key] = body[key];
  }
  if (body.picture !== undefined) user.avatar = body.picture;
  if (body.phone !== undefined || body.mobile !== undefined) {
    user.phone = body.phone !== undefined ? body.phone : body.mobile;
  }
  if (body.emergencyMobile !== undefined) {
    user.emergencyMobile = body.emergencyMobile;
    user.emergencyContact = body.emergencyMobile;
  }
  if (body.address !== undefined || body.currentAddress !== undefined) {
    const addr = body.currentAddress !== undefined ? body.currentAddress : body.address;
    user.schoolAddress = addr;
    user.currentAddress = addr;
  }
  if (body.dob !== undefined || body.dateOfBirth !== undefined) {
    const dob = body.dob !== undefined ? body.dob : body.dateOfBirth;
    user.dob = dob;
    user.dateOfBirth = dob;
  }
  if (body.workExperience !== undefined || body.experience !== undefined) {
    const exp = body.workExperience !== undefined ? body.workExperience : body.experience;
    user.workExperience = exp;
    user.experience = exp;
  }
  if (body.dateOfJoining !== undefined || body.joiningDate !== undefined) {
    const doj = body.dateOfJoining !== undefined ? body.dateOfJoining : body.joiningDate;
    user.dateOfJoining = doj;
    user.joiningDate = doj;
  }

  await user.save({ validateBeforeSave: false });

  const phoneVal = body.phone || body.mobile;
  const addrVal = body.currentAddress || body.address;
  const dobVal = body.dob || body.dateOfBirth;
  const newAvatar = body.avatar || body.picture;

  if (user.role === 'Student') {
    const match = user.referenceId
      ? { _id: user.referenceId }
      : { $or: [{ email: user.email }, { admissionNo: user.username }] };
    const student = await Student.findOne(match);
    if (student) {
      if (body.fullName) {
        const parts = String(body.fullName).trim().split(/\s+/);
        student.firstName = parts[0] || student.firstName;
        student.lastName = parts.slice(1).join(' ');
        student.studentName = String(body.fullName).trim();
        student.fullName = String(body.fullName).trim();
        student.name = String(body.fullName).trim();
      }
      if (phoneVal) student.phone = phoneVal;
      if (body.emergencyMobile) student.emergencyContact = body.emergencyMobile;
      if (body.gender) student.gender = body.gender;
      if (dobVal) student.dob = dobVal;
      if (body.bloodGroup) student.bloodGroup = body.bloodGroup;
      if (body.religion) student.religion = body.religion;
      if (body.caste) student.caste = body.caste;
      if (body.cnic) student.cnic = body.cnic;
      if (body.bForm) student.bForm = body.bForm;
      if (body.fatherName) student.fatherName = body.fatherName;
      if (body.motherName) student.motherName = body.motherName;
      if (addrVal) student.currentAddress = addrVal;
      if (body.permanentAddress) student.permanentAddress = body.permanentAddress;
      if (body.city) student.city = body.city;
      if (newAvatar) student.studentPhoto = newAvatar;
      if (body.rollNo) student.rollNo = body.rollNo;
      if (body.fatherPhone) student.fatherPhone = body.fatherPhone;
      if (body.fatherOccupation) student.fatherOccupation = body.fatherOccupation;
      if (body.fatherCnic) student.fatherCnic = body.fatherCnic;
      if (body.motherPhone) student.motherPhone = body.motherPhone;
      if (body.guardianName) student.guardianName = body.guardianName;
      if (body.guardianRelation) student.guardianRelation = body.guardianRelation;
      if (body.guardianPhone) student.guardianPhone = body.guardianPhone;
      if (body.guardianAddress) student.guardianAddress = body.guardianAddress;
      if (body.academicYear) student.academicYear = body.academicYear;
      if (body.admissionDate) student.admissionDate = body.admissionDate;
      if (body.previousSchool) student.previousSchool = body.previousSchool;
      if (body.previousClassCovered) student.previousClassCovered = body.previousClassCovered;
      await student.save({ validateBeforeSave: false });
    }
  } else if (STAFF_ROLES.includes(user.role)) {
    const match = user.referenceId
      ? { _id: user.referenceId }
      : { $or: [{ email: user.email }, { staffNo: user.username }] };
    const staff = await Staff.findOne(match);
    if (staff) {
      if (body.fullName) {
        const parts = String(body.fullName).trim().split(/\s+/);
        staff.firstName = parts[0] || staff.firstName;
        staff.lastName = parts.slice(1).join(' ');
      }
      if (phoneVal) {
        staff.phone = phoneVal;
        staff.mobile = phoneVal;
      }
      if (body.emergencyMobile) staff.emergencyMobile = body.emergencyMobile;
      if (body.gender) staff.gender = body.gender;
      if (dobVal) {
        staff.dateOfBirth = dobVal;
        staff.dob = dobVal;
      }
      if (body.maritalStatus) staff.maritalStatus = body.maritalStatus;
      if (body.fatherName) staff.fatherName = body.fatherName;
      if (body.motherName) staff.motherName = body.motherName;
      if (body.qualifications) staff.qualifications = body.qualifications;
      if (body.experience || body.workExperience) {
        staff.experience = body.experience || body.workExperience;
      }
      if (addrVal) staff.currentAddress = addrVal;
      if (body.permanentAddress) staff.permanentAddress = body.permanentAddress;
      if (body.bankName) staff.bankName = body.bankName;
      if (body.accountName) staff.accountName = body.accountName;
      if (body.bankAccountNumber) staff.accountNo = body.bankAccountNumber;
      if (body.branchName) staff.branchName = body.branchName;
      if (body.facebookUrl) staff.facebook = body.facebookUrl;
      if (body.twitterUrl) staff.twitter = body.twitterUrl;
      if (body.linkedinUrl) staff.linkedin = body.linkedinUrl;
      if (body.instagramUrl) staff.instagram = body.instagramUrl;
      if (newAvatar) {
        staff.photo = newAvatar;
        staff.staffPhoto = newAvatar;
      }
      if (body.designation) staff.designation = body.designation;
      if (body.department) staff.department = body.department;
      await staff.save({ validateBeforeSave: false });
    }
    if (newAvatar && user.email) {
      await Teacher.updateMany(
        { email: user.email.toLowerCase() },
        { $set: { photo: newAvatar, avatar: newAvatar } }
      ).catch(() => null);
    }
  }

  const userObj = user.toObject ? user.toObject() : { ...user._doc };
  userObj.canDelete = userObj.email?.toLowerCase() !== 'pakroyalcollege@gmail.com' && userObj.canDelete !== false;
  return userObj;
}
