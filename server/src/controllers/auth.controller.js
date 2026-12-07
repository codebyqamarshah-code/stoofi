const { sendLoginAlert, sendVerificationOTP, sendResetPasswordOTP } = require('../utils/mailer');
const User = require('../models/User');
const Notification = require('../models/Notification');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Staff = require('../models/Staff');
const jwt = require('jsonwebtoken');

// Helper to calculate age from Date of Birth string
const calculateAge = (dobString) => {
  if (!dobString) return null;
  const birthDate = new Date(dobString);
  if (isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
};

// Real data detection helpers
const isFakeName = (str) => {
  if (!str || str.trim().length < 2) return false;
  const s = str.trim().toLowerCase();
  const fakeWords = ['asdfgh', 'qwerty', 'dummy', 'sample'];
  if (fakeWords.some(w => s.includes(w))) return true;
  if (/^(.)\1{4,}$/.test(s)) return true;
  if (!/^[a-zA-Z\s'.]+$/.test(s)) return true;
  return false;
};

const isFakePhone = (phoneStr) => {
  if (!phoneStr) return false;
  const digits = phoneStr.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) return true;
  const fakePatterns = [
    '03000000000', '03111111111', '03222222222', '03333333333', 
    '03444444444', '03555555555', '03666666666', '03777777777', 
    '03888888888', '03999999999', '03123456789', '03012345678',
    '923000000000', '923111111111', '923123456789'
  ];
  if (fakePatterns.includes(digits)) return true;
  if (/^(\d)\1+$/.test(digits)) return true;
  return false;
};

const isFakeCnic = (cnicStr) => {
  if (!cnicStr) return false;
  const digits = cnicStr.replace(/\D/g, '');
  if (digits.length !== 13) return true;
  if (/^(\d)\1+$/.test(digits)) return true;
  if (digits === '1234567890123' || digits === '0123456789012') return true;
  return false;
};

// Helper to generate tokens
const generateToken = (user) => {
  return jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
};

// Helper to check live availability of phone, email, username, cnic
exports.checkAvailability = async (req, res) => {
  try {
    const field = (req.query.field || req.body.field || '').trim();
    const value = (req.query.value || req.body.value || '').trim();

    if (field && value) {
      if (field === 'phone') {
        const digits = value.replace(/\D/g, '');
        const last10 = digits.slice(-10);
        const query = {
          $or: [
            { phone: value },
            ...(digits ? [{ phone: digits }] : []),
            ...(last10 && last10.length >= 9 ? [{ phone: { $regex: last10 + '$' } }] : [])
          ]
        };
        const exists = await User.findOne(query);
        const studentExists = exists ? true : await Student.findOne(query);
        const teacherExists = (exists || studentExists) ? true : await Teacher.findOne(query);
        const staffExists = (exists || studentExists || teacherExists) ? true : await Staff.findOne({
          $or: [
            { phone: value },
            { mobile: value },
            ...(digits ? [{ phone: digits }, { mobile: digits }] : []),
            ...(last10 && last10.length >= 9 ? [{ phone: { $regex: last10 + '$' } }, { mobile: { $regex: last10 + '$' } }] : [])
          ]
        });

        if (exists || studentExists || teacherExists || staffExists) {
          return res.status(200).json({
            success: true,
            available: false,
            field: 'phone',
            message: 'This phone number is already registered. Please use a different number.'
          });
        }
        return res.status(200).json({ success: true, available: true, field: 'phone' });
      }

      if (field === 'email') {
        const emailLower = value.toLowerCase();
        const emailRegex = `^${emailLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
        const exists = await User.findOne({ email: { $regex: emailRegex, $options: 'i' } });
        const teacherExists = exists ? true : await Teacher.findOne({ email: { $regex: emailRegex, $options: 'i' } });
        const staffExists = (exists || teacherExists) ? true : await Staff.findOne({ email: { $regex: emailRegex, $options: 'i' } });

        if (exists || teacherExists || staffExists) {
          return res.status(200).json({
            success: true,
            available: false,
            field: 'email',
            message: 'This email address is already registered. Please use another email.'
          });
        }
        return res.status(200).json({ success: true, available: true, field: 'email' });
      }

      if (field === 'username') {
        const usernameLower = value.toLowerCase();
        const exists = await User.findOne({ username: { $regex: `^${usernameLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } });
        if (exists) {
          return res.status(200).json({
            success: true,
            available: false,
            field: 'username',
            message: 'This username is already taken. Please choose another username.'
          });
        }
        return res.status(200).json({ success: true, available: true, field: 'username' });
      }

      if (field === 'cnic') {
        const cleanCnic = value.replace(/\D/g, '');
        const query = {
          $or: [
            { cnic: value },
            ...(cleanCnic ? [{ cnic: cleanCnic }] : []),
            ...(cleanCnic.length === 13 ? [{ cnic: { $regex: cleanCnic } }] : [])
          ]
        };
        const exists = await User.findOne(query);
        const teacherExists = exists ? true : await Teacher.findOne(query);
        const staffExists = (exists || teacherExists) ? true : await Staff.findOne(query);

        if (exists || teacherExists || staffExists) {
          return res.status(200).json({
            success: true,
            available: false,
            field: 'cnic',
            message: 'Another user is already registered with this CNIC number.'
          });
        }
        return res.status(200).json({ success: true, available: true, field: 'cnic' });
      }
    }

    return res.status(200).json({ success: true, available: true });
  } catch (err) {
    console.error('checkAvailability error:', err);
    res.status(500).json({ success: false, message: 'Server error checking availability' });
  }
};

exports.register = async (req, res, next) => {
  try {
    const { 
      username, email, password, role, 
      fullName, firstName, lastName, address, fatherName, phone, 
      dob, joiningDate, studentClass, section, cnic,
      schoolName, schoolAddress, cnicFront, cnicBack,
      picture, previousSchool, previousClassesTaught, experienceYears,
      characterCertificate, experienceLetter
    } = req.body;

    const finalRole = role || 'Student';
    const userAge = calculateAge(dob);
    const isMinorStudent = finalRole === 'Student' && userAge !== null && userAge < 18;

    // Validate strict password rules
    if (!password || password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long and include an uppercase letter, lowercase letter, number, and special character (e.g. @, #, $, %).'
      });
    }

    // Validate real non-fake Name
    const targetFirstName = firstName || (fullName ? fullName.split(' ')[0] : '');
    if (isFakeName(targetFirstName)) {
      return res.status(400).json({
        success: false,
        message: 'First Name appears to be invalid or contains random characters. Please enter a valid real name.'
      });
    }

    // Validate required CNIC for adults and non-minor roles
    if (!isMinorStudent && (!cnic || !cnic.trim())) {
      return res.status(400).json({
        success: false,
        message: 'CNIC / National ID number is required for verification of applicants 18 years or older.'
      });
    }

    // Validate Pakistani Phone & CNIC formats
    const phoneRegex = /^(\+92|92|0)?3[0-9]{9}$/;
    const cnicRegex = /^[0-9]{5}-[0-9]{7}-[0-9]{1}$|^[0-9]{13}$/;

    if (phone) {
      if (!phoneRegex.test(phone.trim()) || isFakePhone(phone.trim())) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or dummy Pakistani phone number format (e.g. 03351234567). Please enter a real phone number.'
        });
      }
    }

    if (cnic) {
      if (!cnicRegex.test(cnic.trim()) || isFakeCnic(cnic.trim())) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or dummy 13-digit Pakistani CNIC format (e.g. 35202-1234567-1). Please enter a real CNIC number.'
        });
      }
    }

    // Check if user exists with email
    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({ success: false, message: 'User already exists with this email address.' });
    }

    if (username && username.trim()) {
      const usernameExists = await User.findOne({ username: username.trim() });
      if (usernameExists) {
        return res.status(400).json({ success: false, message: 'This username is already taken. Please choose another username.' });
      }
    }

    if (cnic) {
      const cnicExists = await User.findOne({ cnic: cnic.trim() });
      if (cnicExists) {
        return res.status(400).json({ success: false, message: 'Another user is already registered with this CNIC number.' });
      }
    }

    if (phone) {
      const phoneExists = await User.findOne({ phone: phone.trim() });
      if (phoneExists) {
        return res.status(400).json({ success: false, message: 'Another user is already registered with this phone number.' });
      }
    }

    // Allow up to 3 Super Admin accounts (e.g. jafferi2008@gmail.com, blankslate022@gmail.com, pakroyalcollege@gmail.com)
    if (finalRole === 'Super Admin') {
      const allowedSuperEmails = ['jafferi2008@gmail.com', 'blankslate022@gmail.com', 'pakroyalcollege@gmail.com'];
      const superAdminCount = await User.countDocuments({ role: 'Super Admin' });
      if (superAdminCount >= 3 && !allowedSuperEmails.includes(email.toLowerCase())) {
        return res.status(400).json({ 
          success: false, 
          message: 'Maximum limit of 3 Super Admin accounts reached.' 
        });
      }
    }

    // Enforce single Admin constraint
    if (finalRole === 'Admin') {
      const existingAdmin = await User.findOne({ role: 'Admin' });
      if (existingAdmin) {
        return res.status(400).json({ 
          success: false, 
          message: 'Admin is already registered. Only one Admin account is allowed.' 
        });
      }
    }

    let roleModel = undefined;
    if (finalRole === 'Student') roleModel = 'Student';
    else if (finalRole === 'Teacher') roleModel = 'Teacher';
    else if (finalRole === 'Parent') roleModel = 'Parent';
    else if (['Accountant', 'Librarian', 'Staff', 'Super Admin', 'Admin'].includes(finalRole)) roleModel = 'Staff';

    const computedFirstName = firstName || (fullName ? fullName.split(' ')[0] : 'User');
    const computedLastName = lastName || (fullName ? fullName.split(' ').slice(1).join(' ') : '');
    const resolvedFullName = fullName ? fullName.trim() : `${computedFirstName} ${computedLastName}`.trim();

    const userPayload = {
      fullName: resolvedFullName,
      firstName: computedFirstName,
      lastName: computedLastName,
      username: username || `${computedFirstName}_${Date.now().toString().slice(-4)}` || email.split('@')[0],
      email,
      password,
      role: finalRole,
      phone: phone || '',
      cnic: cnic || '',
      schoolName: schoolName || '',
      schoolAddress: schoolAddress || address || '',
      cnicFront: cnicFront || '',
      cnicBack: cnicBack || '',
      ...(roleModel ? { roleModel } : {}),
      status: 'Active',
      avatar: picture || ''
    };

    if (finalRole === 'Student') {
      userPayload.subscription = {
        plan: 'Free Trial',
        status: 'Active',
        startDate: new Date(),
        endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      };
    }

    const superAdminExistsForApproval = await User.exists({ role: 'Super Admin' });
    const requiresSuperAdminApproval = !(finalRole === 'Super Admin' && !superAdminExistsForApproval);
    userPayload.status = requiresSuperAdminApproval ? 'Pending' : 'Active';
    userPayload.approvalStatus = requiresSuperAdminApproval ? 'pending' : 'approved';
    userPayload.loginEnabled = !requiresSuperAdminApproval;
    userPayload.signupRoleRequested = finalRole;

    const user = await User.create(userPayload);

    let referenceId = null;

    // Create the associated record based on role
    if (finalRole === 'Student') {
      const student = await Student.create({
        user: user._id,
        firstName: computedFirstName,
        lastName: computedLastName,
        phone: phone || '',
        currentAddress: address || '',
        fatherName: fatherName || '',
        dob: dob || new Date().toISOString(),
        className: studentClass || '1',
        section: section || 'A',
        academicYear: new Date().getFullYear().toString(),
        admissionNo: 'ADM-' + Date.now(),
        gender: 'Male', // Default
        studentPhoto: picture || '',
        previousSchool: previousSchool || '',
        characterCertificate: characterCertificate || ''
      });
      referenceId = student._id;
    } else if (finalRole === 'Teacher') {
      const teacher = await Teacher.create({
        user: user._id,
        firstName: computedFirstName,
        lastName: computedLastName,
        email,
        phone: phone || '',
        joiningDate: joiningDate || Date.now(),
        cnic: cnic || '',
        cnicFront: cnicFront || '',
        cnicBack: cnicBack || '',
        avatar: picture || '',
        gender: 'Male',
        previousSchool: previousSchool || '',
        previousClassesTaught: previousClassesTaught || '',
        experienceYears: experienceYears || '',
        experienceLetter: experienceLetter || ''
      });
      referenceId = teacher._id;
    } else if (roleModel === 'Staff') {
      const staff = await Staff.create({
        user: user._id,
        firstName: computedFirstName,
        lastName: computedLastName,
        email,
        phone: phone || '',
        role: finalRole,
        cnic: cnic || '',
        joiningDate: joiningDate || Date.now()
      });
      referenceId = staff._id;
    }

    // Update the user with the reference ID
    if (referenceId) {
      user.referenceId = referenceId;
      await user.save();
    }

    try {
      await Notification.create({
        title: 'New Signup Approval Required',
        message: `${resolvedFullName} (${user.email}) registered as ${finalRole} and is waiting for Super Admin login permission approval.`,
        type: 'Registration',
        audience: 'Super Admin',
        link: '/dashboard/roles/login-permission?tab=pending',
        metadata: {
          userId: String(user._id),
          fullName: resolvedFullName,
          email: user.email,
          role: finalRole,
          action: 'signup_approval'
        }
      });
      if (finalRole === 'Student') {
        await Notification.create({ title: 'New Student Enrolled', message: `Student ${resolvedFullName} has registered.`, type: 'Registration', audience: 'Teacher' });
      }
    } catch (e) {
      console.error('Notification creation error during register:', e);
    }

    if (requiresSuperAdminApproval) {
      const mongoose = require('mongoose');
      const linkedMatch = { $or: [{ user: user._id }, { email: user.email }] };
      await Promise.all([
        mongoose.models.Student?.updateMany(linkedMatch, { $set: { status: 'Pending', loginEnabled: false } }).catch(() => null),
        mongoose.models.Staff?.updateMany(linkedMatch, { $set: { status: 'Pending', loginEnabled: false } }).catch(() => null),
        mongoose.models.Teacher?.updateMany(linkedMatch, { $set: { status: 'Pending', loginEnabled: false } }).catch(() => null)
      ]);

      return res.status(201).json({
        success: true,
        requiresApproval: true,
        message: `Registration submitted! Your ${finalRole} account is pending Super Admin approval. You will not be able to sign in until the Super Admin grants you login access.`,
        data: {
          _id: user._id,
          fullName: user.fullName || user.username,
          name: user.fullName || user.username,
          username: user.username,
          email: user.email,
          role: user.role,
          status: 'Pending',
          approvalStatus: 'pending',
          loginEnabled: false
        }
      });
    }

    // Generate token
    const token = generateToken(user);

    let additionalData = {};
    if (finalRole === 'Student' && referenceId) {
      additionalData.className = studentClass || '1';
      additionalData.section = section || 'A';
    }

    res.status(201).json({
      success: true,
      data: {
        _id: user._id,
        fullName: user.fullName || user.username,
        name: user.fullName || user.username,
        username: user.username,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        ...additionalData
      },
      token
    });
  } catch (error) {
    console.error("Registration error: ", error);
    next(error);
  }
};

exports.getRegistrationStatus = async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const superAdminCount = await User.countDocuments({ role: 'Super Admin' });
    const hasAdmin = await User.exists({ role: 'Admin' });
    
    return res.status(200).json({
      success: true,
      hasSuperAdmin: superAdminCount >= 3,
      superAdminCount,
      hasAdmin: Boolean(hasAdmin)
    });
  } catch (error) {
    console.error("getRegistrationStatus error:", error);
    return res.status(200).json({
      success: true,
      hasSuperAdmin: false,
      hasAdmin: false
    });
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password, otp, deviceId, deviceName } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide email and password' });
    }

    const cleanEmail = email.trim().toLowerCase();

    let user = await User.findOne({ 
      $or: [
        { email: cleanEmail },
        { username: cleanEmail }
      ]
    }).select('+password +emailOtp +otpExpires +loginAttempts +lockUntil');
    
    if (!user) {
      // Send Security Alert to Super Admin for unrecognized login attempt
      try {
        await Notification.create({
          title: 'Security Alert: Unknown Account Login Attempt',
          message: `Unsuccessful login attempt using unregistered email/username: "${cleanEmail}".`,
          type: 'System',
          audience: 'Super Admin'
        });
      } catch (e) {}

      return res.status(401).json({ success: false, message: 'Invalid credentials. Please check your email or register first.' });
    }

    // Check if account is locked
    if (user.lockUntil && user.lockUntil > Date.now()) {
      const remaining = Math.ceil((user.lockUntil - Date.now()) / 60000);
      return res.status(423).json({ 
        success: false, 
        message: `Account temporarily locked due to too many failed attempts. Try again in ${remaining} minutes.` 
      });
    }

    const isMatch = await user.comparePassword(password);
    
    if (!isMatch) {
      user.loginAttempts = (user.loginAttempts || 0) + 1;
      
      // Notify Super Admin on EVERY failed attempt for security tracking
      try {
        const attemptsLeft = Math.max(0, 5 - user.loginAttempts);
        const title = user.loginAttempts >= 5 ? 'Security Alert: Account Locked' : 'Security Alert: Incorrect Password Entered';
        const message = user.loginAttempts >= 5
          ? `Account ${user.email} has been locked for 15 minutes after 5 failed login attempts.`
          : `Failed password attempt (${user.loginAttempts}/5) detected for account: ${user.email}.`;

        await Notification.create({
          title,
          message,
          type: 'System',
          audience: 'Super Admin'
        });
      } catch (notifErr) {
        console.error('Failed to create login attempt notification:', notifErr);
      }

      // Lock account after 5 failed attempts
      if (user.loginAttempts >= 5) {
        user.lockUntil = Date.now() + 15 * 60 * 1000; // Lock for 15 minutes
      }
      
      try {
        await user.save({ validateBeforeSave: false });
      } catch (saveErr) {
        console.error('Error saving user login attempts:', saveErr);
      }
      
      const attemptsLeft = Math.max(0, 5 - user.loginAttempts);
      const errorMsg = user.loginAttempts >= 5 
        ? 'Maximum attempts reached. Account locked.' 
        : `Incorrect password`;
        
      return res.status(401).json({ success: false, message: errorMsg, attemptsLeft });
    }

    // Reset login attempts on successful password match
    if (user.loginAttempts > 0 || user.lockUntil) {
      user.loginAttempts = 0;
      user.lockUntil = undefined;
      await user.save({ validateBeforeSave: false });
    }

    if (user.approvalStatus === 'pending' || user.status === 'Pending') {
      return res.status(403).json({
        success: false,
        isAccessDenied: true,
        isPendingApproval: true,
        message: 'Permission Denied: Your account is pending Super Admin approval. You cannot log in until the Super Admin grants you login access.'
      });
    }
    if (user.approvalStatus === 'rejected' || user.status === 'Rejected') {
      return res.status(403).json({
        success: false,
        isAccessDenied: true,
        isRejected: true,
        message: user.rejectionReason
          ? `Access Declined: Your signup request was rejected by the Super Admin (${user.rejectionReason}).`
          : 'Access Declined: Your signup request was rejected by the Super Admin.'
      });
    }
    if (user.status !== 'Active' || user.loginEnabled === false) {
      return res.status(403).json({
        success: false,
        isAccessDenied: true,
        message: 'Access Denied: Your login access has been disabled by the administrator.'
      });
    }

    // Check if the current device/browser is already a verified trusted device
    const isDeviceTrusted = Boolean(
      deviceId && 
      Array.isArray(user.trustedDevices) && 
      user.trustedDevices.some(d => d.deviceId === deviceId)
    );

    // --- OTP VERIFICATION FLOW ---
    // If the device is NOT already trusted and no OTP is provided yet, require Email OTP Verification
    if (!isDeviceTrusted && !otp) {
      // Step 1: Generate and Send OTP (Expires in 5 minutes / 300 seconds)
      const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
      user.emailOtp = otpCode;
      user.otpExpires = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes validity
      await user.save({ validateBeforeSave: false });
      
      try {
        await sendVerificationOTP(user.email, user.fullName || user.username, otpCode);
      } catch (e) {
        console.error('Error in sendVerificationOTP:', e);
      }
      
      return res.status(200).json({ 
        success: true, 
        requireOtp: true, 
        email: user.email, 
        message: 'New device/browser detected. A 6-digit verification code has been sent to your email.' 
      });
    } else if (!isDeviceTrusted && otp) {
      // Step 2: Validate OTP for the new device
      if (user.emailOtp !== otp) {
        return res.status(400).json({ success: false, message: 'Invalid verification code.' });
      }
      
      if (!user.otpExpires || user.otpExpires < new Date()) {
        return res.status(400).json({ success: false, message: 'This verification code has expired. Please request a new code.' });
      }
      
      // OTP is valid - register this device as trusted so future logins on this system don't ask again
      user.emailOtp = undefined;
      user.otpExpires = undefined;
      user.isEmailVerified = true;
      user.lastLogin = Date.now();

      if (deviceId) {
        if (!Array.isArray(user.trustedDevices)) {
          user.trustedDevices = [];
        }
        const existingIdx = user.trustedDevices.findIndex(d => d.deviceId === deviceId);
        if (existingIdx >= 0) {
          user.trustedDevices[existingIdx].lastUsed = new Date();
        } else {
          user.trustedDevices.push({
            deviceId,
            deviceName: deviceName || 'Web Browser',
            lastUsed: new Date()
          });
        }
      }

      await user.save({ validateBeforeSave: false });
    } else if (isDeviceTrusted) {
      // Device is already trusted! Update lastUsed timestamp and lastLogin without asking OTP
      if (deviceId && Array.isArray(user.trustedDevices)) {
        const existingIdx = user.trustedDevices.findIndex(d => d.deviceId === deviceId);
        if (existingIdx >= 0) {
          user.trustedDevices[existingIdx].lastUsed = new Date();
        }
      }
      user.lastLogin = Date.now();
      await user.save({ validateBeforeSave: false });
    }
    // --- END OTP VERIFICATION FLOW ---

    try {
      if (user.role === 'Super Admin') {
        await Notification.create({ 
          title: '🚨 Security Alert: Super Admin Login Detected', 
          message: `The Super Admin account (${user.email}) was just accessed from a new session. If this wasn't you, secure your account immediately.`, 
          type: 'System', 
          audience: 'Super Admin' 
        });
      } else {
        await Notification.create({ 
          title: 'User Login', 
          message: `${user.fullName || user.username} (${user.role}) successfully logged in.`, 
          type: 'Login', 
          audience: 'Super Admin' 
        });
      }
    } catch (e) {}

    const token = generateToken(user);

    res.cookie('token', token, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    let additionalData = {};
    if (user.role === 'Student') {
      let studentData = await Student.findOne({ user: user._id });
      if (!studentData && user.referenceId) {
        studentData = await Student.findById(user.referenceId);
      }
      if (!studentData && (user.email || user.username)) {
        studentData = await Student.findOne({
          $or: [
            ...(user.email ? [{ email: user.email }] : []),
            ...(user.username ? [{ admissionNo: user.username }, { rollNo: user.username }] : [])
          ]
        });
      }
      if (studentData) {
        if (!studentData.user) {
          Student.findByIdAndUpdate(studentData._id, { user: user._id }).catch(() => {});
        }
        if (!user.referenceId) {
          User.findByIdAndUpdate(user._id, { referenceId: studentData._id }).catch(() => {});
        }
        additionalData.referenceId = studentData._id;
        additionalData.studentId = studentData._id;
        additionalData.className = studentData.className;
        additionalData.section = studentData.section;
        additionalData.admissionNo = studentData.admissionNo;
        additionalData.rollNo = studentData.rollNo;
      } else if (user.referenceId) {
        additionalData.referenceId = user.referenceId;
        additionalData.studentId = user.referenceId;
      }
    }

    // Send email alert for high-privileged roles
    if (user.role === 'Super Admin' || user.role === 'Admin') {
      try {
        const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'Unknown';
        await sendLoginAlert(user.email, user.fullName || user.username, user.role, ip);
      } catch (e) {
        console.error('Login alert email error:', e);
      }
    }
    
    const canDelete = user.email?.toLowerCase() !== 'pakroyalcollege@gmail.com' && user.canDelete !== false;

    res.status(200).json({
      success: true,
      data: {
        _id: user._id,
        fullName: user.fullName || user.username,
        name: user.fullName || user.username,
        username: user.username,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        canDelete,
        ...additionalData
      },
      token
    });
  } catch (error) {
    console.error('Login Endpoint Exception:', error);
    next(error);
  }
};

exports.logout = (req, res) => {
  res.clearCookie('token', { path: '/' });
  res.status(200).json({ success: true, message: 'Logged out successfully' });
};

exports.getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id)
      .select('-cnicFront -cnicBack -characterCertificate -experienceLetter')
      .lean();
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    
    if (user.role === 'Student') {
      let studentData = null;
      // Priority 1: referenceId (set during auth register)
      if (user.referenceId) {
        studentData = await Student.findById(user.referenceId).lean();
      }
      // Priority 2: user._id stored in Student.user field
      if (!studentData) {
        studentData = await Student.findOne({ user: user._id }).lean();
      }
      if (!studentData && (user.email || user.username)) {
        // Build or/conditions
        const orConditions = [];
        if (user.email) orConditions.push({ email: user.email });
        if (user.username) {
          orConditions.push({ admissionNo: user.username });
          orConditions.push({ rollNo: user.username });
        }
        // Match by full name as last resort (firstName + lastName combined)
        const nameParts = (user.fullName || user.name || '').trim().split(/\s+/);
        if (nameParts.length >= 1 && nameParts[0]) {
          orConditions.push({
            firstName: { $regex: new RegExp('^' + nameParts[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') }
          });
        }
        if (orConditions.length > 0) {
          studentData = await Student.findOne({ $or: orConditions }).lean();
        }
      }
      if (studentData) {
        // Auto-link admin-created students to their User account for faster future lookups
        if (!studentData.user) {
          Student.findByIdAndUpdate(studentData._id, { user: user._id }).catch(() => {});
          // Also update User.referenceId for next time
          if (!user.referenceId) {
            User.findByIdAndUpdate(user._id, { referenceId: studentData._id }).catch(() => {});
          }
        }
        user.referenceId = studentData._id;
        user.studentId = studentData._id;
        user.className = studentData.className || user.className;
        user.section = studentData.section || user.section;
        user.rollNo = studentData.rollNo || user.rollNo;
        user.admissionNo = studentData.admissionNo || user.admissionNo;
        user.gender = studentData.gender || user.gender;
        user.fatherName = studentData.fatherName || user.fatherName;
        user.fatherPhone = studentData.fatherPhone;
        user.fatherOccupation = studentData.fatherOccupation;
        user.fatherCnic = studentData.fatherCnic;
        user.motherName = studentData.motherName;
        user.motherPhone = studentData.motherPhone;
        user.guardianName = studentData.guardianName;
        user.guardianRelation = studentData.guardianRelation;
        user.guardianPhone = studentData.guardianPhone;
        user.guardianAddress = studentData.guardianAddress;
        user.dob = studentData.dob || user.dob;
        user.dateOfBirth = studentData.dob || user.dob;
        user.bloodGroup = studentData.bloodGroup || user.bloodGroup;
        user.religion = studentData.religion;
        user.caste = studentData.caste;
        user.nationality = studentData.nationality;
        user.cnic = studentData.cnic || studentData.bForm || user.cnic;
        user.bForm = studentData.bForm;
        user.academicYear = studentData.academicYear;
        user.admissionDate = studentData.admissionDate || studentData.joiningDate;
        user.joiningDate = studentData.admissionDate || studentData.joiningDate;
        user.currentAddress = studentData.currentAddress || studentData.address || user.address;
        user.permanentAddress = studentData.permanentAddress;
        user.city = studentData.city;
        user.emergencyContact = studentData.emergencyContact;
        user.medicalHistory = studentData.medicalHistory;
        user.previousSchool = studentData.previousSchool || studentData.previousSchoolName;
        user.previousClassCovered = studentData.previousClassCovered;
        if (studentData.studentPhoto || studentData.photo) {
          user.avatar = user.avatar || studentData.studentPhoto || studentData.photo;
        }
      }
    } else if (['Teacher', 'Staff', 'Admin', 'Super Admin', 'Accountant', 'Librarian'].includes(user.role)) {
      let staffData = null;
      if (user.referenceId) {
        staffData = await Staff.findById(user.referenceId).lean();
      }
      if (!staffData && (user.email || user.username)) {
        staffData = await Staff.findOne({
          $or: [
            { email: user.email },
            { staffNo: user.username },
            { mobile: user.phone || user.username }
          ]
        }).lean();
      }
      if (staffData) {
        user.designation = staffData.designation || user.designation;
        user.department = staffData.department || user.department;
        user.basicSalary = staffData.basicSalary || staffData.salary;
        user.dateOfJoining = staffData.dateOfJoining || staffData.joiningDate;
        user.joiningDate = staffData.dateOfJoining || staffData.joiningDate;
        user.contractType = staffData.contractType || 'Permanent';
        user.epfNo = staffData.epfNo || staffData.staffNo || '';
        user.fatherName = staffData.fatherName || user.fatherName;
        user.motherName = staffData.motherName;
        user.qualifications = staffData.qualifications || staffData.qualificationLevel;
        user.experience = staffData.experience;
        user.bankName = staffData.bankName;
        user.accountName = staffData.accountName;
        user.bankAccountNumber = staffData.accountNo;
        user.branchName = staffData.branchName;
        user.gender = staffData.gender || user.gender;
        user.dob = staffData.dateOfBirth || staffData.dob || user.dob;
        user.dateOfBirth = staffData.dateOfBirth || staffData.dob || user.dob;
        user.maritalStatus = staffData.maritalStatus;
        user.emergencyMobile = staffData.emergencyMobile;
        user.currentAddress = staffData.currentAddress || user.address;
        user.permanentAddress = staffData.permanentAddress;
        user.facebookUrl = staffData.facebook;
        user.twitterUrl = staffData.twitter;
        user.linkedinUrl = staffData.linkedin;
        user.instagramUrl = staffData.instagram;
      }
    }
    
    user.canDelete = user.email?.toLowerCase() !== 'pakroyalcollege@gmail.com' && user.canDelete !== false;
    res.status(200).json({ success: true, data: user });
  } catch (error) {
    next(error);
  }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const {
      fullName, phone, mobile, emergencyMobile, address, currentAddress, permanentAddress,
      dob, dateOfBirth, gender, maritalStatus, fatherName, motherName,
      qualifications, workExperience, experience, drivingLicense,
      bankName, accountName, bankAccountNumber, branchName,
      facebookUrl, twitterUrl, linkedinUrl, instagramUrl, avatar,
      rollNo, bloodGroup, religion, caste, cnic, bForm, city,
      fatherPhone, fatherOccupation, fatherCnic, motherPhone,
      guardianName, guardianRelation, guardianPhone, guardianAddress,
      academicYear, admissionDate, previousSchool, previousClassCovered,
      designation, department
    } = req.body;

    if (fullName !== undefined) user.fullName = fullName;
    if (phone !== undefined || mobile !== undefined) user.phone = phone || mobile;
    if (emergencyMobile !== undefined) {
      user.emergencyMobile = emergencyMobile;
      user.emergencyContact = emergencyMobile;
    }
    if (address !== undefined || currentAddress !== undefined) {
      user.schoolAddress = currentAddress || address;
      user.currentAddress = currentAddress || address;
    }
    if (permanentAddress !== undefined) user.permanentAddress = permanentAddress;
    if (avatar !== undefined) user.avatar = avatar;
    if (gender !== undefined) user.gender = gender;
    if (dob !== undefined || dateOfBirth !== undefined) {
      user.dob = dob || dateOfBirth;
      user.dateOfBirth = dob || dateOfBirth;
    }
    if (maritalStatus !== undefined) user.maritalStatus = maritalStatus;
    if (fatherName !== undefined) user.fatherName = fatherName;
    if (motherName !== undefined) user.motherName = motherName;
    if (qualifications !== undefined) user.qualifications = qualifications;
    if (workExperience !== undefined || experience !== undefined) {
      user.workExperience = workExperience || experience;
      user.experience = workExperience || experience;
    }
    if (drivingLicense !== undefined) user.drivingLicense = drivingLicense;
    if (city !== undefined) user.city = city;
    if (bloodGroup !== undefined) user.bloodGroup = bloodGroup;
    if (religion !== undefined) user.religion = religion;
    if (caste !== undefined) user.caste = caste;
    if (cnic !== undefined) user.cnic = cnic;
    if (bForm !== undefined) user.bForm = bForm;
    if (rollNo !== undefined) user.rollNo = rollNo;
    if (designation !== undefined) user.designation = designation;
    if (department !== undefined) user.department = department;
    if (bankName !== undefined) user.bankName = bankName;
    if (accountName !== undefined) user.accountName = accountName;
    if (bankAccountNumber !== undefined) user.bankAccountNumber = bankAccountNumber;
    if (branchName !== undefined) user.branchName = branchName;
    if (facebookUrl !== undefined) user.facebookUrl = facebookUrl;
    if (twitterUrl !== undefined) user.twitterUrl = twitterUrl;
    if (linkedinUrl !== undefined) user.linkedinUrl = linkedinUrl;
    if (instagramUrl !== undefined) user.instagramUrl = instagramUrl;
    if (fatherPhone !== undefined) user.fatherPhone = fatherPhone;
    if (fatherOccupation !== undefined) user.fatherOccupation = fatherOccupation;
    if (fatherCnic !== undefined) user.fatherCnic = fatherCnic;
    if (motherPhone !== undefined) user.motherPhone = motherPhone;
    if (guardianName !== undefined) user.guardianName = guardianName;
    if (guardianRelation !== undefined) user.guardianRelation = guardianRelation;
    if (guardianPhone !== undefined) user.guardianPhone = guardianPhone;
    if (guardianAddress !== undefined) user.guardianAddress = guardianAddress;
    if (academicYear !== undefined) user.academicYear = academicYear;
    if (admissionDate !== undefined) user.admissionDate = admissionDate;
    if (previousSchool !== undefined) user.previousSchool = previousSchool;
    if (previousClassCovered !== undefined) user.previousClassCovered = previousClassCovered;

    await user.save({ validateBeforeSave: false });

    if (user.role === 'Student') {
      const studentMatch = user.referenceId ? { _id: user.referenceId } : { $or: [{ email: user.email }, { admissionNo: user.username }] };
      const student = await Student.findOne(studentMatch);
      if (student) {
        if (fullName) {
          const parts = fullName.trim().split(' ');
          student.firstName = parts[0] || student.firstName;
          student.lastName = parts.slice(1).join(' ') || student.lastName;
        }
        if (phone || mobile) student.phone = phone || mobile;
        if (emergencyMobile) student.emergencyContact = emergencyMobile;
        if (gender) student.gender = gender;
        if (dob || dateOfBirth) student.dob = dob || dateOfBirth;
        if (bloodGroup) student.bloodGroup = bloodGroup;
        if (religion) student.religion = religion;
        if (caste) student.caste = caste;
        if (cnic || bForm) {
          student.cnic = cnic || student.cnic;
          student.bForm = bForm || student.bForm;
        }
        if (fatherName) student.fatherName = fatherName;
        if (motherName) student.motherName = motherName;
        if (currentAddress || address) student.currentAddress = currentAddress || address;
        if (permanentAddress) student.permanentAddress = permanentAddress;
        if (city) student.city = city;
        if (avatar) student.studentPhoto = avatar;
        if (rollNo) student.rollNo = rollNo;
        if (fatherPhone) student.fatherPhone = fatherPhone;
        if (fatherOccupation) student.fatherOccupation = fatherOccupation;
        if (fatherCnic) student.fatherCnic = fatherCnic;
        if (motherPhone) student.motherPhone = motherPhone;
        if (guardianName) student.guardianName = guardianName;
        if (guardianRelation) student.guardianRelation = guardianRelation;
        if (guardianPhone) student.guardianPhone = guardianPhone;
        if (guardianAddress) student.guardianAddress = guardianAddress;
        if (academicYear) student.academicYear = academicYear;
        if (admissionDate) student.admissionDate = admissionDate;
        if (previousSchool) student.previousSchool = previousSchool;
        if (previousClassCovered) student.previousClassCovered = previousClassCovered;
        await student.save({ validateBeforeSave: false });
      }
    } else if (['Teacher', 'Staff', 'Admin', 'Super Admin', 'Accountant', 'Librarian'].includes(user.role)) {
      const staffMatch = user.referenceId ? { _id: user.referenceId } : { $or: [{ email: user.email }, { staffNo: user.username }] };
      const staff = await Staff.findOne(staffMatch);
      if (staff) {
        if (fullName) {
          const parts = fullName.trim().split(' ');
          staff.firstName = parts[0] || staff.firstName;
          staff.lastName = parts.slice(1).join(' ') || staff.lastName;
        }
        if (phone || mobile) {
          staff.phone = phone || mobile;
          staff.mobile = phone || mobile;
        }
        if (emergencyMobile) staff.emergencyMobile = emergencyMobile;
        if (gender) staff.gender = gender;
        if (dob || dateOfBirth) {
          staff.dateOfBirth = dob || dateOfBirth;
          staff.dob = dob || dateOfBirth;
        }
        if (maritalStatus) staff.maritalStatus = maritalStatus;
        if (fatherName) staff.fatherName = fatherName;
        if (motherName) staff.motherName = motherName;
        if (qualifications) staff.qualifications = qualifications;
        if (experience || workExperience) staff.experience = experience || workExperience;
        if (currentAddress || address) staff.currentAddress = currentAddress || address;
        if (permanentAddress) staff.permanentAddress = permanentAddress;
        if (bankName) staff.bankName = bankName;
        if (accountName) staff.accountName = accountName;
        if (bankAccountNumber) staff.accountNo = bankAccountNumber;
        if (branchName) staff.branchName = branchName;
        if (facebookUrl) staff.facebook = facebookUrl;
        if (twitterUrl) staff.twitter = twitterUrl;
        if (linkedinUrl) staff.linkedin = linkedinUrl;
        if (instagramUrl) staff.instagram = instagramUrl;
        if (avatar) staff.photo = avatar;
        if (designation) staff.designation = designation;
        if (department) staff.department = department;
        await staff.save({ validateBeforeSave: false });
      }
    }

    res.status(200).json({ success: true, message: 'Profile updated successfully', data: user });
  } catch (error) {
    next(error);
  }
};

exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ 
      $or: [{ email: cleanEmail }, { username: cleanEmail }] 
    });

    if (!user) {
      // Ambiguous response for security
      return res.status(200).json({ 
        success: true, 
        message: 'If an account exists for this email, a verification code has been sent.' 
      });
    }

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    user.resetOtp = otpCode;
    user.resetOtpExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes valid window
    await user.save({ validateBeforeSave: false });

    try {
      await sendResetPasswordOTP(user.email, user.fullName || user.username, otpCode);
    } catch (e) {
      console.error('sendResetPasswordOTP error:', e);
    }

    return res.status(200).json({
      success: true,
      message: 'A 6-digit password reset code has been sent to your email.'
    });
  } catch (error) {
    next(error);
  }
};

exports.resendOtp = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email address is required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ 
      $or: [{ email: cleanEmail }, { username: cleanEmail }] 
    }).select('+emailOtp +otpExpires');

    if (!user) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    const newOtp = Math.floor(100000 + Math.random() * 900000).toString();
    user.emailOtp = newOtp;
    user.otpExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
    await user.save({ validateBeforeSave: false });

    try {
      await sendVerificationOTP(user.email, user.fullName || user.username, newOtp);
    } catch (e) {
      console.error('sendVerificationOTP resend error:', e);
    }

    return res.status(200).json({
      success: true,
      message: 'A new 6-digit verification code has been sent to your email.'
    });
  } catch (error) {
    next(error);
  }
};

exports.verifyResetOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Email and OTP code are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ 
      $or: [{ email: cleanEmail }, { username: cleanEmail }] 
    }).select('+resetOtp +resetOtpExpires');

    if (!user || user.resetOtp !== otp) {
      return res.status(400).json({ success: false, message: 'Invalid verification code.' });
    }

    if (!user.resetOtpExpires || user.resetOtpExpires < new Date()) {
      return res.status(400).json({ success: false, message: 'This verification code has expired. Please request a new code.' });
    }

    // Extend window by 15 minutes so user has ample time to set new password on Step 3
    user.resetOtpExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save({ validateBeforeSave: false });

    return res.status(200).json({ success: true, message: 'OTP verified successfully.' });
  } catch (error) {
    next(error);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword) {
      return res.status(400).json({ success: false, message: 'All fields are required.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters long.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ 
      $or: [{ email: cleanEmail }, { username: cleanEmail }] 
    }).select('+password +resetOtp +resetOtpExpires');

    if (!user || user.resetOtp !== otp || !user.resetOtpExpires || user.resetOtpExpires < new Date()) {
      return res.status(400).json({ success: false, message: 'Invalid or expired session. Please request a new code.' });
    }

    user.password = newPassword;
    user.resetOtp = undefined;
    user.resetOtpExpires = undefined;
    user.loginAttempts = 0;
    user.lockUntil = undefined;
    await user.save();

    try {
      await Notification.create({
        title: 'Security Alert: Password Changed',
        message: `Password was successfully reset for account: ${user.email}.`,
        type: 'System',
        audience: 'Super Admin'
      });
    } catch (e) {}

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully. You can now log in with your new password.'
    });
  } catch (error) {
    next(error);
  }
};

exports.resetAllUsersData = async (req, res, next) => {
  try {
    // Delete all user accounts and role records to start 100% fresh from 0
    await User.deleteMany({});
    await Student.deleteMany({});
    await Teacher.deleteMany({});
    await Staff.deleteMany({});
    try {
      await Notification.deleteMany({});
    } catch (e) {}

    return res.status(200).json({
      success: true,
      message: 'All registered users, Super Admins, Admins, Teachers, Students, and Staff data have been successfully deleted. System reset to 0.'
    });
  } catch (error) {
    next(error);
  }
};
