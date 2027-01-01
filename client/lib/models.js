import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

// User Schema
const userSchema = new mongoose.Schema({
  fullName: {
    type: String
  },
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: 3
  },
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  },
  password: {
    type: String,
    required: true,
    minlength: 6,
    select: false
  },
  role: {
    type: String,
    enum: ['Super Admin', 'Admin', 'Teacher', 'Student', 'Parent', 'Accountant', 'Cashier', 'Finance Manager', 'Librarian', 'Staff'],
    default: 'Student'
  },
  canDelete: {
    type: Boolean,
    default: true
  },
  status: {
    type: String,
    enum: ['Active', 'Inactive', 'Pending', 'Rejected'],
    default: 'Active'
  },
  loginEnabled: {
    type: Boolean,
    default: true
  },
  approvalStatus: {
    type: String,
    enum: ['approved', 'pending', 'rejected'],
    default: 'approved'
  },
  signupRoleRequested: {
    type: String,
    default: ''
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  approvedAt: {
    type: Date,
    default: null
  },
  rejectionReason: {
    type: String,
    default: ''
  },
  lastLogin: {
    type: Date
  },
  referenceId: {
    type: mongoose.Schema.Types.ObjectId,
    refPath: 'roleModel'
  },
  roleModel: {
    type: String,
    enum: ['Student', 'Teacher', 'Parent', 'Staff']
  },
  firstName: { type: String },
  lastName: { type: String },
  schoolName: { type: String },
  schoolAddress: { type: String },
  phone: { type: String },
  cnic: { type: String },
  cnicFront: { type: String },
  cnicBack: { type: String },
  avatar: { type: String },
  gender: { type: String },
  dob: { type: String },
  dateOfBirth: { type: String },
  maritalStatus: { type: String },
  fatherName: { type: String },
  motherName: { type: String },
  qualifications: { type: String },
  experience: { type: String },
  workExperience: { type: String },
  drivingLicense: { type: String },
  emergencyMobile: { type: String },
  emergencyContact: { type: String },
  currentAddress: { type: String },
  permanentAddress: { type: String },
  city: { type: String },
  bloodGroup: { type: String },
  religion: { type: String },
  caste: { type: String },
  bForm: { type: String },
  rollNo: { type: String },
  admissionNo: { type: String, trim: true },
  passwordSetByUser: { type: Boolean, default: true },
  department: { type: String },
  designation: { type: String },
  basicSalary: { type: Number },
  epfNo: { type: String },
  contractType: { type: String },
  dateOfJoining: { type: String },
  joiningDate: { type: String },
  bankName: { type: String },
  accountName: { type: String },
  bankAccountNumber: { type: String },
  branchName: { type: String },
  facebookUrl: { type: String },
  twitterUrl: { type: String },
  linkedinUrl: { type: String },
  instagramUrl: { type: String },
  fatherPhone: { type: String },
  fatherOccupation: { type: String },
  fatherCnic: { type: String },
  motherPhone: { type: String },
  guardianName: { type: String },
  guardianRelation: { type: String },
  guardianPhone: { type: String },
  guardianAddress: { type: String },
  academicYear: { type: String },
  admissionDate: { type: String },
  previousSchool: { type: String },
  previousClassCovered: { type: String },
  emailOtp: { type: String, select: false },
  otpExpires: { type: Date, select: false },
  resetOtp: { type: String, select: false },
  resetOtpExpires: { type: Date, select: false },
  isEmailVerified: { type: Boolean, default: false },
  loginAttempts: { type: Number, default: 0 },
  lockUntil: { type: Date },
  subscription: {
    plan: { type: String, default: 'None' },
    status: { type: String, default: 'Active' },
    startDate: { type: Date },
    endDate: { type: Date }
  }
}, { timestamps: true });

userSchema.pre('save', async function() {
  if (!this.isModified('password')) {
    return;
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);

// Student Schema
const studentSchema = new mongoose.Schema({
  // 1. STUDENT CORE IDENTITY (Top Priority)
  studentName: { type: String, trim: true },
  name: { type: String, trim: true },
  fullName: { type: String, trim: true },
  firstName: { type: String, required: true, trim: true },
  lastName: { type: String, default: '', trim: true },
  gender: { type: String, default: 'Male' },
  dob: { type: String, default: '2015-01-01' },
  cnic: { type: String, trim: true },
  bForm: { type: String, trim: true },
  bloodGroup: { type: String },
  religion: { type: String },
  caste: { type: String },
  nationality: { type: String, default: 'Pakistani' },
  studentPhoto: { type: String },
  photo: { type: String },
  medicalHistory: { type: String },

  // 2. FATHER DETAILS
  fatherName: { type: String, trim: true },
  fatherCnic: { type: String, trim: true },
  fatherPhone: { type: String, trim: true },
  fatherOccupation: { type: String, trim: true },
  father: {
    name: { type: String },
    phone: { type: String },
    cnic: { type: String },
    occupation: { type: String }
  },

  // 3. MOTHER DETAILS
  motherName: { type: String, trim: true },
  motherCnic: { type: String, trim: true },
  motherPhone: { type: String, trim: true },
  motherOccupation: { type: String, trim: true },
  mother: {
    name: { type: String },
    phone: { type: String },
    occupation: { type: String }
  },

  // 4. GUARDIAN DETAILS
  guardianName: { type: String, trim: true },
  guardianRelation: { type: String, trim: true },
  guardianPhone: { type: String, trim: true },
  guardianCnic: { type: String, trim: true },
  guardianOccupation: { type: String, trim: true },
  guardianEmail: { type: String, trim: true },
  guardianAddress: { type: String, trim: true },
  guardian: {
    name: { type: String },
    relation: { type: String },
    phone: { type: String },
    cnic: { type: String },
    occupation: { type: String },
    address: { type: String },
    email: { type: String }
  },

  // 5. ADDRESS & CONTACT DETAILS
  address: { type: String, trim: true },
  currentAddress: { type: String, trim: true },
  permanentAddress: { type: String, trim: true },
  city: { type: String, trim: true },
  phone: { type: String, trim: true },
  whatsapp: { type: String, trim: true },
  email: { type: String, trim: true },
  emergencyContact: { type: mongoose.Schema.Types.Mixed },
  emergencyContactName: { type: String, trim: true },
  emergencyContactRelation: { type: String, trim: true },
  emergencyContactPhone: { type: String, trim: true },

  // 6. ACADEMIC & INSTITUTION DETAILS
  admissionNo: { type: String, required: true, unique: true, trim: true },
  rollNo: { type: String, trim: true },
  academicYear: { type: String, default: () => `${new Date().getFullYear()}` },
  sessionName: { type: String, default: '' },
  sessionStartDate: { type: String, default: '' },
  sessionEndDate: { type: String, default: '' },
  programDuration: { type: String, default: '', trim: true },
  programName: { type: String, default: '' },
  className: { type: String, default: 'FSC OTT' },
  section: { type: String, default: 'A' },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
  studentGroup: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentGroup', default: null },
  admissionDate: { type: String },
  joiningDate: { type: String },
  studentCode: { type: String, trim: true },
  type: { type: String, default: 'Regular' },
  status: { type: String, default: 'Active' },
  loginEnabled: { type: Boolean, default: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  isPermanentProfile: { type: Boolean, default: true },
  activeEnrollmentCount: { type: Number, default: 1 },
  tcNo: { type: String },
  remarks: { type: String },

  // 7. DOCUMENTS & PREVIOUS EDUCATION
  document1: { type: String },
  document2: { type: String },
  cnicFront: { type: String },
  cnicBack: { type: String },
  qualificationLevel: { type: String },
  qualificationDocument: { type: String },
  qualifications: [{
    qualification: { type: String },
    institution: { type: String },
    awardingBody: { type: String },
    completionYear: { type: String },
    rollNumber: { type: String },
    totalMarks: { type: Number },
    obtainedMarks: { type: Number },
    percentage: { type: String },
    grade: { type: String },
    resultStatus: { type: String, default: 'Passed' },
    documentUrl: { type: String }
  }],
  documents: [{
    docType: { type: String },
    status: { type: String, default: 'Pending' },
    verified: { type: Boolean, default: false },
    documentUrl: { type: String }
  }],
  previousSchool: { type: String },
  previousInstituteType: { type: String },
  previousClassCovered: { type: String },
  previousSchoolDocument: { type: String },
  previousSchoolName: { type: String },
  previousSchoolAddress: { type: String },
  characterCertificate: { type: String },
  otherInfo: { type: String },
  behaviourPoints: { type: Number, default: 0 },
  carryForwardAmount: { type: Number, default: 0 },
  cardTemplate: { type: String, default: 'classic-navy' },
  cardLayout: { type: String, default: 'horizontal' },
  themeStyle: { type: String, default: 'classic-navy' },
  subjects: [{ type: String }],

  // 8. FEES, CONCESSIONS & FINANCIALS
  feeAdmission: { type: Number, default: 0 },
  feeTuition: { type: Number, default: 0 },
  feeTransport: { type: Number, default: 0 },
  feeSecurity: { type: Number, default: 0 },
  feeExam: { type: Number, default: 0 },
  feeOther: { type: Number, default: 0 },
  feeGross: { type: Number, default: 0 },
  feeCriteria: { 
    type: String, 
    enum: ['Monthly', 'Semester', 'Annual', 'Diploma / Custom', 'Lump-sum'], 
    default: 'Monthly' 
  },
  feePeriodCount: { type: Number, default: 1 },
  totalProgramFee: { type: Number, default: 0 },
  totalSemesters: { type: Number, default: 8 },
  semesterFee: { type: Number, default: 0 },
  concessionType: { type: String, default: 'None' },
  concessionValue: { type: Number, default: 0 },
  concessionDiscount: { type: Number, default: 0 },
  concessionReason: { type: String, default: '' },
  netPayable: { type: Number, default: 0 },
  feeNetPayable: { type: Number, default: 0 },
  feePlan: { type: mongoose.Schema.Types.Mixed },
  feesGroup: { type: String, default: '' },
  invoiceNotes: { type: String, default: '' }
}, { timestamps: true });

// Pre-validate & pre-save hook to ensure studentName, name, and fullName are always populated
studentSchema.pre('validate', function(next) {
  const calculated = [this.firstName, this.lastName].filter(Boolean).join(' ').trim();
  if (!this.studentName || this.studentName.trim() === '') this.studentName = calculated;
  if (!this.name || this.name.trim() === '') this.name = calculated;
  if (!this.fullName || this.fullName.trim() === '') this.fullName = calculated;
  if (typeof next === 'function') next();
});

studentSchema.pre('save', function(next) {
  const calculated = [this.firstName, this.lastName].filter(Boolean).join(' ').trim();
  if (!this.studentName || this.studentName.trim() === '') this.studentName = calculated;
  if (!this.name || this.name.trim() === '') this.name = calculated;
  if (!this.fullName || this.fullName.trim() === '') this.fullName = calculated;
  if (typeof next === 'function') next();
});

// Indexes for high-performance student searches and pagination
studentSchema.index({ status: 1, className: 1, section: 1 });
studentSchema.index({ academicYear: 1 });
studentSchema.index({ cnic: 1 });
studentSchema.index({ phone: 1 });
studentSchema.index({ createdAt: -1 });

export const Student = mongoose.models.Student || mongoose.model('Student', studentSchema);

// Staff Schema (Handles Super Admin, Admin, Staff, Accountant, Librarian)
const staffSchema = new mongoose.Schema({
  staffNo: { type: String, trim: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  role: { type: String, default: 'Teacher', trim: true },
  firstName: { type: String, required: true, trim: true },
  lastName: { type: String, trim: true, default: '' },
  fatherName: { type: String, trim: true, default: '' },
  email: { type: String, trim: true, default: '' },
  phone: { type: String, trim: true, default: '' },
  mobile: { type: String, trim: true, default: '' },
  emergencyMobile: { type: String, trim: true, default: '' },
  gender: { type: String, default: 'Male' },
  dateOfBirth: { type: String, default: '' },
  dob: { type: String, default: '' },
  dateOfJoining: { type: String, default: '' },
  joiningDate: { type: Date, default: Date.now },
  maritalStatus: { type: String, default: 'Single' },
  cnic: { type: String, trim: true, default: '' },
  cnicFront: { type: String, default: '' },
  cnicBack: { type: String, default: '' },
  cv: { type: String, default: '' },
  lastDegree: { type: String, default: '' },
  qualificationLevel: { type: String, default: '' },
  qualificationDocument: { type: String, default: '' },
  document1: { type: String, default: '' },
  currentAddress: { type: String, default: '' },
  permanentAddress: { type: String, default: '' },
  qualifications: { type: String, default: '' },
  experience: { type: String, default: '' },
  departmentId: { type: String, default: '' },
  department: { type: String, default: '', trim: true },
  departmentCode: { type: String, default: '', trim: true, uppercase: true },
  designationId: { type: String, default: '' },
  designation: { type: String, default: '', trim: true },
  designationCode: { type: String, default: '', trim: true, uppercase: true },
  basicSalary: { type: Number, default: 0 },
  salary: { type: Number, default: 0 },
  allowances: { type: Number, default: 0 },
  deductions: { type: Number, default: 0 },
  bankName: { type: String, default: '' },
  accountNo: { type: String, default: '' },
  accountName: { type: String, default: '' },
  branchName: { type: String, default: '' },
  ifscCode: { type: String, default: '' },
  photo: { type: String, default: '' },
  staffPhoto: { type: String, default: '' },
  facebook: { type: String, default: '' },
  twitter: { type: String, default: '' },
  linkedin: { type: String, default: '' },
  instagram: { type: String, default: '' },
  status: { type: String, default: 'Active' },
  loginEnabled: { type: Boolean, default: true }
}, { timestamps: true, strict: false });

// Indexes for staff lookups and filtering
staffSchema.index({ staffNo: 1 });
staffSchema.index({ email: 1 });
staffSchema.index({ role: 1, status: 1 });
staffSchema.index({ department: 1 });

export const Staff = mongoose.models.Staff || mongoose.model('Staff', staffSchema);

// Teacher Schema
const teacherSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  firstName: { type: String, required: true },
  lastName: { type: String },
  email: { type: String, required: true },
  phone: { type: String },
  joiningDate: { type: Date, default: Date.now },
  cnic: { type: String },
  avatar: { type: String },
  gender: { type: String, default: 'Male' },
  status: { type: String, enum: ['Active', 'Inactive', 'Pending', 'Rejected'], default: 'Pending' },
  loginEnabled: { type: Boolean, default: true },
  // Class assignment
  assignedClass: { type: String, default: '' },
  assignedSection: { type: String, default: '' },
  subjects: [{ type: String }]
}, { timestamps: true });

export const Teacher = mongoose.models.Teacher || mongoose.model('Teacher', teacherSchema);

// IDCard Schema
const idCardSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  role: { type: String, enum: ['Student', 'Teacher', 'Staff'], default: 'Student' },
  cardLayout: { type: String, enum: ['vertical', 'horizontal'], default: 'vertical' },
  themeStyle: { type: String, default: 'stoofi-emerald' },
  headerText: { type: String, default: 'OFFICIAL IDENTITY CARD' },
  footerText: { type: String, default: 'Principal Signature & Seal' },
  showPhoto: { type: Boolean, default: true },
  showAdmissionNo: { type: Boolean, default: true },
  showRollNo: { type: Boolean, default: true },
  showClass: { type: Boolean, default: true },
  showSection: { type: Boolean, default: true },
  showFatherName: { type: Boolean, default: true },
  showPhone: { type: Boolean, default: true },
  showBloodGroup: { type: Boolean, default: true },
  showDob: { type: Boolean, default: true },
  showDesignation: { type: Boolean, default: false },
  showDepartment: { type: Boolean, default: false },
  showQrBarcode: { type: Boolean, default: true },
  uploadedBackground: { type: String, default: '' },
  uploadedLogo: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  isDefault: { type: Boolean, default: false }
}, { timestamps: true });

export const IDCard = mongoose.models.IDCard || mongoose.model('IDCard', idCardSchema);

// Certificate Schema
const certificateSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, index: true },
  type: { type: String, required: true, trim: true, default: 'Transfer Certificate' },
  description: { type: String, trim: true, default: '' },
  headerTitle: { type: String, trim: true, default: '' },
  headerSubtitle: { type: String, trim: true, default: 'TO WHOM IT MAY CONCERN' },
  templateBody: { 
    type: String, 
    required: true, 
    default: 'This is to certify that [student_name], Son/Daughter of [father_name], having Admission No [admission_no] and Roll No [roll_no], is/was a bona fide student of Class [class_name] (Section [section]) in this institution for the Academic Session [academic_session]. During their stay, their conduct and academic character were exemplary. We wish them all success in their future endeavors.' 
  },
  footerLeft: { type: String, trim: true, default: 'Date of Issue' },
  footerCenter: { type: String, trim: true, default: 'Class Teacher / Checked By' },
  footerRight: { type: String, trim: true, default: 'Principal / Authorized Seal' },
  themeStyle: { 
    type: String, 
    enum: ['classic-gold', 'stoofi-emerald', 'royal-navy', 'crimson-merit', 'minimal-tech', 'academic-navy', 'modern-slate'],
    default: 'classic-gold'
  },
  showStudentPhoto: { type: Boolean, default: true },
  showAdmissionNo: { type: Boolean, default: true },
  showRollNo: { type: Boolean, default: true },
  showClass: { type: Boolean, default: true },
  showSection: { type: Boolean, default: true },
  showFatherName: { type: Boolean, default: true },
  showDob: { type: Boolean, default: true },
  showGender: { type: Boolean, default: true },
  showIssueDate: { type: Boolean, default: true },
  showQrBarcode: { type: Boolean, default: true },
  showSeal: { type: Boolean, default: true },
  showSignatureLeft: { type: Boolean, default: true },
  showSignatureCenter: { type: Boolean, default: true },
  showSignatureRight: { type: Boolean, default: true },
  showSchoolHeader: { type: Boolean, default: true },
  uploadedBackground: { type: String, default: '' },
  uploadedSeal: { type: String, default: '' },
  uploadedSignature: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
  isDefault: { type: Boolean, default: false }
}, { timestamps: true });

export const Certificate = mongoose.models.Certificate || mongoose.model('Certificate', certificateSchema);

// Class Schema
const classSchema = new mongoose.Schema({
  name: { type: String, required: true },
  sections: [{ type: String }]
}, { timestamps: true });

export const Class = mongoose.models.Class || mongoose.model('Class', classSchema);

// Section Schema
const sectionSchema = new mongoose.Schema({
  name: { type: String, required: true },
  capacity: { type: Number }
}, { timestamps: true });

export const Section = mongoose.models.Section || mongoose.model('Section', sectionSchema);

// Setting Schema
const settingSchema = new mongoose.Schema({
  schoolName: { type: String, default: 'Pak Royal College Sharaqpur' },
  schoolCode: { type: String, default: 'PRC-001' },
  phone: { type: String, default: '03 111 444 810' },
  email: { type: String, default: 'info@pakroyalcollege.edu.pk' },
  address: { type: String, default: 'Lal Puli Stop Main Jaranwala Road Sharaqpur Sharif District Sheikhupura' },
  schoolLogo: { type: String, default: '/pak-royal-college-logo.png' },
  currency: { type: String, default: 'PKR' },
  currencySymbol: { type: String, default: 'Rs.' },
  academicYear: { type: String, default: '2026' },
  academicYears: [{ type: mongoose.Schema.Types.Mixed }],
  session: { type: String, default: '2026' },
  sessionStartMonth: { type: String, default: 'January' },
  dateFormat: { type: String, default: 'DD/MM/YYYY' },
  language: { type: String, default: 'English' },
  timezone: { type: String, default: 'Asia/Karachi' },
  tagline: { type: String, default: '' },
  footerText: { type: String, default: '' },
  website: { type: String, default: '' },
  examRule: { type: mongoose.Schema.Types.Mixed, default: {} },
  feeInvoiceSettings: { type: mongoose.Schema.Types.Mixed, default: {} },
  studentFieldSettings: [{ type: mongoose.Schema.Types.Mixed }],
  staffFieldSettings: [{ type: mongoose.Schema.Types.Mixed }],
  emailSettings: { type: mongoose.Schema.Types.Mixed, default: {} },
  smsSettings: { type: mongoose.Schema.Types.Mixed, default: {} },
  paymentSettings: { type: mongoose.Schema.Types.Mixed, default: {} },
  weekendSettings: [{ type: mongoose.Schema.Types.Mixed }],
  twoFactorSettings: { type: mongoose.Schema.Types.Mixed, default: {} },
  customFieldsStudent: [{ type: mongoose.Schema.Types.Mixed }],
  customFieldsStaff: [{ type: mongoose.Schema.Types.Mixed }],
  baseSetups: [{ type: mongoose.Schema.Types.Mixed }],
  themeSettings: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { strict: false, timestamps: true });

export const Setting = mongoose.models.Setting || mongoose.model('Setting', settingSchema);

// Attendance Schema
const attendanceSchema = new mongoose.Schema({
  date: { type: Date, required: true },
  userType: { type: String, enum: ['Student', 'Staff', 'Teacher'], default: 'Student' },
  recordId: { type: mongoose.Schema.Types.ObjectId },
  admissionNo: { type: String, default: '' },
  rollNo: { type: String, default: '' },
  className: { type: String, default: '' },
  section: { type: String, default: '' },
  name: { type: String },
  status: { type: String, enum: ['Present', 'Absent', 'Late', 'Half Day', 'Holiday'], default: 'Present' },
  note: { type: String, default: '' },
  remarks: { type: String, default: '' }
}, { timestamps: true });

// Indexes for attendance queries
attendanceSchema.index({ date: 1, userType: 1 });
attendanceSchema.index({ recordId: 1, date: 1 });

export const Attendance = mongoose.models.Attendance || mongoose.model('Attendance', attendanceSchema);

// ── ACCOUNTS MODULE SCHEMAS ──

// Chart of Account Schema
const chartOfAccountSchema = new mongoose.Schema({
  accountCode: { type: String, required: true, trim: true, index: true },
  accountName: { type: String, required: true, trim: true },
  accountType: { 
    type: String, 
    required: true, 
    enum: ['Asset', 'Liability', 'Equity', 'Income', 'Expense'],
    default: 'Asset'
  },
  parentAccount: { type: mongoose.Schema.Types.ObjectId, ref: 'ChartOfAccount', default: null },
  description: { type: String, default: '' },
  openingBalance: { type: Number, default: 0 },
  currentBalance: { type: Number, default: 0 },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
  isSystem: { type: Boolean, default: false }
}, { timestamps: true });

export const ChartOfAccount = mongoose.models.ChartOfAccount || mongoose.model('ChartOfAccount', chartOfAccountSchema);

// Bank Account Schema
const bankAccountSchema = new mongoose.Schema({
  bankName: { type: String, required: true, trim: true },
  accountTitle: { type: String, required: true, trim: true },
  accountNumber: { type: String, required: true, trim: true },
  branchName: { type: String, default: '' },
  branchCode: { type: String, default: '' },
  accountType: { 
    type: String, 
    enum: ['Current', 'Savings', 'Money Market', 'Cash Account'],
    default: 'Current'
  },
  chartOfAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChartOfAccount' },
  openingBalance: { type: Number, default: 0 },
  openingBalanceDate: { type: Date, default: Date.now },
  currentBalance: { type: Number, default: 0 },
  currency: { type: String, default: 'PKR' },
  description: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true }
}, { timestamps: true });

export const BankAccount = mongoose.models.BankAccount || mongoose.model('BankAccount', bankAccountSchema);

// Income Schema
const incomeSchema = new mongoose.Schema({
  receiptNo: { type: String, index: true },
  title: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, min: 0 },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChartOfAccount' },
  categoryName: { type: String, default: 'General Revenue' },
  bankAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount' },
  bankAccountName: { type: String, default: 'Cash in Safe' },
  date: { type: Date, default: Date.now, index: true },
  paymentMethod: { 
    type: String, 
    enum: ['Cash', 'Bank Deposit', 'Bank Transfer', 'Cheque', 'JazzCash', 'Easypaisa', 'EasyPaisa', 'Online Payment', 'Other'],
    default: 'Cash'
  },
  referenceNo: { type: String, default: '' },
  payerName: { type: String, default: '' },
  payerContact: { type: String, default: '' },
  description: { type: String, default: '' },
  attachment: { type: String, default: '' },
  status: { 
    type: String, 
    enum: ['Received', 'Pending', 'Void'],
    default: 'Received',
    index: true
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdByName: { type: String, default: 'Accounts Officer' }
}, { timestamps: true });

export const Income = mongoose.models.Income || mongoose.model('Income', incomeSchema);

// Expense Schema
const expenseSchema = new mongoose.Schema({
  voucherNo: { type: String, index: true },
  title: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, min: 0 },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChartOfAccount' },
  categoryName: { type: String, default: 'General Operating Expense' },
  bankAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount' },
  bankAccountName: { type: String, default: 'Cash in Safe' },
  date: { type: Date, default: Date.now, index: true },
  paymentMethod: { 
    type: String, 
    enum: ['Cash', 'Bank Deposit', 'Bank Transfer', 'Cheque', 'JazzCash', 'Easypaisa', 'EasyPaisa', 'Online Payment', 'Other'],
    default: 'Cash'
  },
  payeeName: { type: String, default: '' },
  invoiceNo: { type: String, default: '' },
  referenceNo: { type: String, default: '' },
  description: { type: String, default: '' },
  attachment: { type: String, default: '' },
  status: { 
    type: String, 
    enum: ['Paid', 'Pending', 'Void'],
    default: 'Paid',
    index: true
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdByName: { type: String, default: 'Accounts Officer' }
}, { timestamps: true });

export const Expense = mongoose.models.Expense || mongoose.model('Expense', expenseSchema);

// FundTransfer Schema
const fundTransferSchema = new mongoose.Schema({
  transferNo: { type: String, index: true },
  fromAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount', required: true },
  fromAccountName: { type: String, required: true },
  toAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount', required: true },
  toAccountName: { type: String, required: true },
  amount: { type: Number, required: true, min: 1 },
  date: { type: Date, default: Date.now, index: true },
  referenceNo: { type: String, default: '' },
  transferMethod: { 
    type: String, 
    enum: ['Internal Transfer', 'Cheque', 'Online Banking', 'Cash Deposit'],
    default: 'Internal Transfer'
  },
  description: { type: String, default: '' },
  attachment: { type: String, default: '' },
  status: { 
    type: String, 
    enum: ['Completed', 'Pending', 'Cancelled', 'Reversed'],
    default: 'Completed',
    index: true
  },
  reversedTransferId: { type: mongoose.Schema.Types.ObjectId, ref: 'FundTransfer' },
  reversalReason: { type: String, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdByName: { type: String, default: 'Accounts Officer' }
}, { timestamps: true });

export const FundTransfer = mongoose.models.FundTransfer || mongoose.model('FundTransfer', fundTransferSchema);

// FeePayment Schema
const feePaymentSchema = new mongoose.Schema({
  receiptNo: { type: String, trim: true, unique: true, sparse: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', index: true },
  studentName: { type: String, required: true },
  admissionNo: { type: String, default: '', trim: true, index: true },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesInvoice', index: true },
  invoiceNo: { type: String, default: '' },
  billingMonth: { type: String, default: '' },
  allocations: [{
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesInvoice' },
    invoiceNo: { type: String, default: '' },
    billingMonth: { type: String, default: '' },
    allocatedAmount: { type: Number, default: 0 }
  }],
  allocatedAmount: { type: Number, default: 0 },
  unallocatedCreditAmount: { type: Number, default: 0 },
  amount: { type: Number, required: true },
  fine: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  netAmount: { type: Number, required: true },
  paymentMethod: { type: String, default: 'Cash' },
  bankName: { type: String, default: '' },
  bankAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount', default: null },
  transactionRef: { type: String, default: '', trim: true },
  chequeNumber: { type: String, default: '' },
  chequeDate: { type: Date, default: null },
  clearanceStatus: { type: String, enum: ['Cleared', 'Pending', 'Bounced', 'N/A'], default: 'Cleared' },
  proofAttachment: { type: String, default: '' },
  verificationStatus: { type: String, enum: ['Confirmed', 'Pending', 'Rejected', 'Reversed'], default: 'Confirmed', index: true },
  bankPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'BankPayment', default: null },
  incomeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Income', default: null },
  date: { type: Date, default: Date.now, index: true },
  note: { type: String, default: '' },
  collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  collectedByName: { type: String, default: 'Cashier' },
  collectedByRole: { type: String, default: 'Accountant' },
  isReversed: { type: Boolean, default: false },
  reversedAt: { type: Date, default: null },
  reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reversalReason: { type: String, default: '' }
}, { timestamps: true });

feePaymentSchema.index({ createdAt: -1 });
export const FeePayment = mongoose.models.FeePayment || mongoose.model('FeePayment', feePaymentSchema);

// Notice Schema
const noticeSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String },
  date: { type: Date, default: Date.now },
  published: { type: Boolean, default: true },
  audience: { type: String, enum: ['All', 'Students', 'Teachers', 'Parents', 'Staff', 'Directors'], default: 'All' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

export const Notice = mongoose.models.Notice || mongoose.model('Notice', noticeSchema);

// Event Schema
const eventSchema = new mongoose.Schema({
  title: { type: String, required: true },
  eventFor: { type: String, default: 'All' },
  audience: { type: String, default: 'All' },
  category: { type: String, default: 'Event' },
  startDate: { type: String, default: () => new Date().toISOString().split('T')[0] },
  endDate: { type: String, default: () => new Date().toISOString().split('T')[0] },
  date: { type: String, default: () => new Date().toISOString().split('T')[0] },
  location: { type: String, default: 'Main Campus' },
  description: { type: String, default: '' },
  status: { type: String, enum: ['Upcoming', 'Ongoing', 'Completed'], default: 'Upcoming' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

export const Event = mongoose.models.Event || mongoose.model('Event', eventSchema);

// Todo Schema
const todoSchema = new mongoose.Schema({
  title: { type: String, required: true },
  completed: { type: Boolean, default: false },
  dueDate: { type: Date },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

export const Todo = mongoose.models.Todo || mongoose.model('Todo', todoSchema);

// Notification Schema
const notificationSchema = new mongoose.Schema({
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, enum: ['Registration', 'Login', 'System', 'Event'], default: 'System' },
  isRead: { type: Boolean, default: false },
  audience: { type: String, default: 'Super Admin' },
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  link: { type: String, default: '' },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

export const Notification = mongoose.models.Notification || mongoose.model('Notification', notificationSchema);

// ExamType Schema
const examTypeSchema = new mongoose.Schema({
  name: { type: String, required: true },
  isAveragePassing: { type: Boolean, default: true }
}, { timestamps: true });

export const ExamType = mongoose.models.ExamType || mongoose.model('ExamType', examTypeSchema);

// Subject Schema
const subjectSchema = new mongoose.Schema({
  name: { type: String, required: true },
  code: { type: String, default: '' },
  type: { type: String, enum: ['Theory', 'Practical', 'Both'], default: 'Theory' },
  category: { type: String, default: 'Compulsory' },
  author: { type: String, default: '' },
  className: { type: String, default: '' },
  section: { type: String, default: '' },
  isOptional: { type: Boolean, default: false }
}, { timestamps: true });

export const Subject = mongoose.models.Subject || mongoose.model('Subject', subjectSchema);

// FrontendCMS Schema
const frontendCmsSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  manageTheme: {
    activeTheme: { type: String, default: 'edulia' },
    primaryColor: { type: String, default: '#087f77' },
    secondaryColor: { type: String, default: '#0c2436' },
    accentColor: { type: String, default: '#64e2bc' },
    showAnimations: { type: Boolean, default: true },
    heroStyle: { type: String, default: 'slider' }
  },
  headerContent: {
    phone: { type: String, default: '03 111 444 810' },
    email: { type: String, default: 'info@pakroyalcollege.edu.pk' },
    openingHours: { type: String, default: 'Mon - Sat: 8:00 AM - 2:30 PM' },
    address: { type: String, default: 'Lal Puli Stop Main Jaranwala Road Sharaqpur Sharif' },
    announcementText: { type: String, default: 'ADMISSIONS OPEN 2026-2027' },
    facebook: { type: String, default: '' },
    twitter: { type: String, default: '' },
    linkedin: { type: String, default: '' },
    instagram: { type: String, default: '' },
    youtube: { type: String, default: '' },
    showTopBar: { type: Boolean, default: true },
    ctaButtonText: { type: String, default: 'Login Portal' },
    ctaButtonLink: { type: String, default: '/login' }
  },
  footerContent: {
    about: { type: String, default: 'Pak Royal College Sharaqpur — Empowering students with modern academic excellence, character building, and digital campus automation.' },
    copyright: { type: String, default: '© 2026 Pak Royal College Sharaqpur. All rights reserved.' },
    address: { type: String, default: 'Lal Puli Stop Main Jaranwala Road Sharaqpur Sharif District Sheikhupura' },
    phone: { type: String, default: '03 111 444 810' },
    email: { type: String, default: 'info@pakroyalcollege.edu.pk' },
    showNewsletter: { type: Boolean, default: true }
  },
  homeSlider: { type: [mongoose.Schema.Types.Mixed], default: [] },
  photoGallery: { type: [mongoose.Schema.Types.Mixed], default: [] },
  videoGallery: { type: [mongoose.Schema.Types.Mixed], default: [] },
  expertTeacher: { type: [mongoose.Schema.Types.Mixed], default: [] },
  result: { type: [mongoose.Schema.Types.Mixed], default: [] },
  classRoutine: { type: [mongoose.Schema.Types.Mixed], default: [] },
  examRoutine: { type: [mongoose.Schema.Types.Mixed], default: [] },
  academicCalendar: { type: [mongoose.Schema.Types.Mixed], default: [] },
  aoraPagebuilder: { type: [mongoose.Schema.Types.Mixed], default: [] },
  pages: { type: [mongoose.Schema.Types.Mixed], default: [] },
  menu: { type: [mongoose.Schema.Types.Mixed], default: [] },
  newsCategory: { type: [mongoose.Schema.Types.Mixed], default: [] },
  newsList: { type: [mongoose.Schema.Types.Mixed], default: [] },
  newsComments: { type: [mongoose.Schema.Types.Mixed], default: [] },
  testimonial: { type: [mongoose.Schema.Types.Mixed], default: [] },
  courseCategory: { type: [mongoose.Schema.Types.Mixed], default: [] },
  courseList: { type: [mongoose.Schema.Types.Mixed], default: [] },
  contactMessage: { type: [mongoose.Schema.Types.Mixed], default: [] },
  donor: { type: [mongoose.Schema.Types.Mixed], default: [] },
  formDownload: { type: [mongoose.Schema.Types.Mixed], default: [] },
  speechSlider: { type: [mongoose.Schema.Types.Mixed], default: [] },
  builderSections: { type: [mongoose.Schema.Types.Mixed], default: [] }
}, { timestamps: true, minimize: false });

export const FrontendCMS = mongoose.models.FrontendCMS || mongoose.model('FrontendCMS', frontendCmsSchema);

// ─────────────────────────────────────────────────────────────────────────────
// ACADEMIC PROGRAM MANAGEMENT & MULTI-ENROLLMENT ARCHITECTURE
// ─────────────────────────────────────────────────────────────────────────────

const academicCategorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  code: { type: String, required: true, trim: true, uppercase: true, unique: true },
  description: { type: String, default: '' },
  applicableStageType: { type: String, enum: ['Part', 'Semester', 'Term', 'Module'], default: 'Semester' },
  displayOrder: { type: Number, default: 0 },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

export const AcademicCategory = mongoose.models.AcademicCategory || mongoose.model('AcademicCategory', academicCategorySchema);

const affiliationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true, uppercase: true, unique: true },
  type: { 
    type: String, 
    enum: [
      'Technical Board',
      'Board',
      'Board of Intermediate & Secondary Education',
      'University',
      'Council',
      'Medical Council',
      'Pharmacy Council',
      'Nursing Council',
      'Vocational Agency',
      'Institute',
      'Autonomous Body'
    ], 
    default: 'Technical Board' 
  },
  approvalReference: { type: String, default: '' },
  verificationEvidence: { type: String, default: '' },
  validityFrom: { type: String, default: '' },
  validityTo: { type: String, default: '' },
  contactPerson: { type: String, default: '' },
  contactPhone: { type: String, default: '' },
  contactEmail: { type: String, default: '' },
  address: { type: String, default: '' },
  authorizationStatus: { 
    type: String, 
    enum: ['Approved', 'Affiliated', 'Pending', 'Pending Renewal', 'Conditional', 'Suspended', 'Expired'], 
    default: 'Approved' 
  },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

export const Affiliation = mongoose.models.Affiliation || mongoose.model('Affiliation', affiliationSchema);

const campusSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true, uppercase: true, unique: true },
  address: { type: String, default: 'Lal Puli Stop Main Jaranwala Road Sharaqpur Sharif District Sheikhupura' },
  phone: { type: String, default: '03 111 444 810' },
  email: { type: String, default: 'info@pakroyalcollege.edu.pk' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  isMainCampus: { type: Boolean, default: false }
}, { timestamps: true });

export const Campus = mongoose.models.Campus || mongoose.model('Campus', campusSchema);

const academicSessionSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  year: { type: Number, required: true },
  startYear: { type: Number },
  endYear: { type: Number },
  startDate: { type: String, default: '' },
  endDate: { type: String, default: '' },
  isCurrent: { type: Boolean, default: false },
  status: { type: String, enum: ['Active', 'Closed', 'Upcoming'], default: 'Active' }
}, { timestamps: true });

export const AcademicSession = mongoose.models.AcademicSession || mongoose.model('AcademicSession', academicSessionSchema);

const programSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true, uppercase: true, unique: true },
  qualificationName: { type: String, default: '' },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicCategory', required: true },
  categoryName: { type: String, default: '' },
  department: { type: String, default: 'Academics' },
  description: { type: String, default: '' },
  academicPattern: { type: String, enum: ['Annual', 'Semester', 'Term', 'Modular'], default: 'Annual' },
  defaultDuration: { type: String, default: '2 Years' },
  totalStages: { type: Number, default: 2 },
  stageType: { type: String, enum: ['Part', 'Semester', 'Term', 'Module'], default: 'Part' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

export const Program = mongoose.models.Program || mongoose.model('Program', programSchema);

const programOfferingSchema = new mongoose.Schema({
  title: { type: String, required: true },
  programId: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', required: true },
  programName: { type: String, required: true },
  programCode: { type: String, required: true },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicCategory' },
  categoryName: { type: String, default: '' },
  campusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus' },
  campusName: { type: String, default: 'Main Campus - Sharaqpur Sharif' },
  affiliationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Affiliation' },
  affiliationName: { type: String, default: 'Punjab Board of Technical Education (PBTE)' },
  sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession' },
  sessionName: { type: String, default: '2026-2028' },
  sessionYear: { type: Number, default: 2026 },
  sessionStartDate: { type: String, default: '' },
  sessionEndDate: { type: String, default: '' },
  curriculumVersion: { type: String, default: 'Scheme 2026 v1.0' },
  duration: { type: String, default: '2 Years' },
  academicPattern: { type: String, default: 'Annual' },
  stageType: { type: String, default: 'Part' },
  totalStages: { type: Number, default: 2 },
  admissionStartDate: { type: String, default: '' },
  admissionEndDate: { type: String, default: '' },
  seatCapacity: { type: Number, default: 60 },
  enrolledCount: { type: Number, default: 0 },
  feePlan: {
    admissionFee: { type: Number, default: 5000 },
    tuitionFeePerTerm: { type: Number, default: 25000 },
    registrationFee: { type: Number, default: 3000 },
    labPracticalFee: { type: Number, default: 2000 },
    examFee: { type: Number, default: 2000 },
    libraryFee: { type: Number, default: 1000 },
    customFees: [{
      name: { type: String, default: '' },
      amount: { type: Number, default: 0 }
    }],
    totalEstimate: { type: Number, default: 38000 },
    installmentsAllowed: { type: Boolean, default: true },
    installmentsCount: { type: Number, default: 2 }
  },
  documentRequirements: [{
    name: { type: String, required: true },
    key: { type: String, required: true },
    required: { type: Boolean, default: true },
    description: { type: String, default: '' }
  }],
  dynamicFieldSchema: [{
    key: { type: String, required: true },
    label: { type: String, required: true },
    type: { type: String, enum: ['text', 'number', 'select', 'multiselect', 'date', 'textarea'], default: 'text' },
    options: [{ type: String }],
    required: { type: Boolean, default: false },
    placeholder: { type: String, default: '' },
    helpText: { type: String, default: '' }
  }],
  status: { type: String, enum: ['Approved', 'Draft', 'Suspended', 'Archived'], default: 'Approved' },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

export const ProgramOffering = mongoose.models.ProgramOffering || mongoose.model('ProgramOffering', programOfferingSchema);

const batchSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, default: '' },
  offeringId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProgramOffering', required: true },
  programId: { type: mongoose.Schema.Types.ObjectId, ref: 'Program' },
  shift: { type: String, enum: ['Morning', 'Evening', 'Weekend'], default: 'Morning' },
  startDate: { type: String, default: '' },
  endDate: { type: String, default: '' },
  capacity: { type: Number, default: 60 },
  currentEnrolled: { type: Number, default: 0 },
  roomNumber: { type: String, default: '' },
  coordinatorName: { type: String, default: '' },
  sections: [{ type: String, default: 'A' }],
  status: { type: String, enum: ['Active', 'Completed', 'Upcoming'], default: 'Active' }
}, { timestamps: true });

export const Batch = mongoose.models.Batch || mongoose.model('Batch', batchSchema);

const admissionCounterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, trim: true },
  type: { type: String, enum: ['admission', 'roll', 'studentCode'], required: true },
  year: { type: Number, required: true },
  scope: { type: String, default: 'institution' },
  sequence: { type: Number, default: 0, required: true }
}, { timestamps: true });

export const AdmissionCounter = mongoose.models.AdmissionCounter || mongoose.model('AdmissionCounter', admissionCounterSchema);

const studentEnrollmentSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  studentCode: { type: String, default: '' },
  studentName: { type: String, required: true },
  offeringId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProgramOffering', required: true },
  programId: { type: mongoose.Schema.Types.ObjectId, ref: 'Program' },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicCategory' },
  campusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus' },
  affiliationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Affiliation' },
  sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession' },
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch' },
  programName: { type: String, required: true },
  programCode: { type: String, default: '' },
  categoryName: { type: String, default: '' },
  campusName: { type: String, default: 'Main Campus - Sharaqpur Sharif' },
  affiliationName: { type: String, default: '' },
  sessionName: { type: String, default: '' },
  sessionStartDate: { type: String, default: '' },
  sessionEndDate: { type: String, default: '' },
  duration: { type: String, default: '', trim: true },
  batchName: { type: String, default: '' },
  sectionName: { type: String, default: 'A' },
  shift: { type: String, enum: ['Morning', 'Evening', 'Weekend'], default: 'Morning' },
  admissionYear: { type: Number, required: true },
  admissionDate: { type: String, required: true },
  admissionNumber: { type: String, required: true, unique: true },
  rollNumber: { type: String, required: true },
  applicationStatus: { 
    type: String, 
    enum: ['Draft', 'Submitted', 'Under Review', 'Accepted', 'Rejected'], 
    default: 'Accepted' 
  },
  rejectionReason: { type: String, default: '' },
  enrollmentStatus: { 
    type: String, 
    enum: ['Pending', 'Active', 'Deferred', 'Withdrawn', 'Completed', 'Cancelled'], 
    default: 'Active' 
  },
  externalRegistrationStatus: { 
    type: String, 
    enum: ['Not Submitted', 'Submitted', 'Approved', 'Rejected'], 
    default: 'Not Submitted' 
  },
  externalRegistrationNumber: { type: String, default: '' },
  externalExamRollNo: { type: String, default: '' },
  financeStatus: { 
    type: String, 
    enum: ['Clear', 'Partially Paid', 'Overdue'], 
    default: 'Clear' 
  },
  academicStage: { type: String, default: 'Part I' },
  academicResultStatus: { 
    type: String, 
    enum: ['Pending', 'Passed', 'Failed', 'Reappear'], 
    default: 'Pending' 
  },
  admissionType: { 
    type: String, 
    enum: ['Regular', 'Private', 'Transfer', 'Transfer / Migration', 'Self-Finance', 'Readmission', 'Scholarship'], 
    default: 'Regular' 
  },
  previousQualifications: [{
    qualification: { type: String, default: '' },
    institute: { type: String, default: '' },
    awardingBody: { type: String, default: '' },
    passingYear: { type: String, default: '' },
    rollNo: { type: String, default: '' },
    totalMarks: { type: Number, default: 0 },
    obtainedMarks: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    grade: { type: String, default: '' },
    resultStatus: { type: String, enum: ['Passed', 'Result Awaiting', 'Compartment'], default: 'Passed' },
    documentUrl: { type: String, default: '' }
  }],
  dynamicFields: { type: mongoose.Schema.Types.Mixed, default: {} },
  programSpecificData: { type: mongoose.Schema.Types.Mixed, default: {} },
  documents: [{
    name: { type: String, required: true },
    key: { type: String, required: true },
    fileUrl: { type: String, default: '' },
    requirementType: { type: String, enum: ['Required', 'Optional', 'Not Applicable'], default: 'Required' },
    status: { type: String, enum: ['Pending', 'Submitted', 'Verified', 'Exempted', 'Rejected'], default: 'Pending' },
    verificationOfficer: { type: String, default: '' },
    verifiedAt: { type: Date },
    rejectionReason: { type: String, default: '' }
  }],
  feeStructureSnapshot: {
    admissionFee: { type: Number, default: 0 },
    tuitionFee: { type: Number, default: 0 },
    registrationFee: { type: Number, default: 0 },
    labFee: { type: Number, default: 0 },
    examFee: { type: Number, default: 0 },
    libraryFee: { type: Number, default: 0 },
    totalFee: { type: Number, default: 0 },
    concessionAmount: { type: Number, default: 0 },
    concessionReason: { type: String, default: '' },
    concessionApprovedBy: { type: String, default: '' },
    netPayable: { type: Number, default: 0 },
    challanGenerated: { type: Boolean, default: false },
    challanNumber: { type: String, default: '' }
  },
  history: [{
    action: { type: String, required: true },
    fromStatus: { type: String, default: '' },
    toStatus: { type: String, default: '' },
    actor: { type: String, default: 'System' },
    timestamp: { type: Date, default: Date.now },
    reason: { type: String, default: '' }
  }]
}, { timestamps: true });

export const StudentEnrollment = mongoose.models.StudentEnrollment || mongoose.model('StudentEnrollment', studentEnrollmentSchema);

// FeesInvoice Schema
const feesInvoiceSchema = new mongoose.Schema({ 
  invoiceNo: { type: String, trim: true, unique: true, sparse: true },
  challanNo: String,
  issueYear: { type: Number, default: () => new Date().getFullYear() },
  sequenceNumber: { type: Number, default: null },
  idempotencyKey: { type: String, trim: true, unique: true, sparse: true },
  billingMonth: String,
  billingPeriodKey: { type: String, default: '', index: true },
  billingFrequency: { type: String, default: 'Monthly' },
  issueDate: { type: Date, default: Date.now },
  dueDate: mongoose.Schema.Types.Mixed,
  studentId: { type: mongoose.Schema.Types.Mixed },
  student: String, 
  fatherName: String,
  rollNo: String,
  admissionNo: String,
  className: String,
  programId: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  programName: { type: String, default: '' },
  offeringId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProgramOffering', default: null },
  sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
  sessionName: { type: String, default: '' },
  academicYear: { type: String, default: '' },
  semesterLabel: { type: String, default: '' },
  section: String,
  feeGroupId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesGroup', default: null },
  feeStructureId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeeStructure', default: null },
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentFeeAssignment', default: null },
  feeType: String,
  feeCriteria: { type: String, default: 'Monthly' },
  feePeriod: { type: String, default: '1 Month' },
  feeItems: [{
    feeTypeId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesType', default: null },
    head: String,
    category: { type: String, default: '' },
    amount: Number,
    isRecurring: { type: Boolean, default: true }
  }],
  subtotal: { type: Number, default: 0 },
  amount: Number, 
  waiver: { type: Number, default: 0 },
  approvedDiscount: { type: Number, default: 0 },
  discountReason: { type: String, default: '' },
  fine: { type: Number, default: 0 },
  applicableFine: { type: Number, default: 0 },
  fineReason: { type: String, default: '' },
  netPayable: { type: Number, default: 0 },
  paid: { type: Number, default: 0 },
  allocatedPaid: { type: Number, default: 0 },
  creditApplied: { type: Number, default: 0 },
  previousArrears: { type: Number, default: 0 },
  balance: { type: Number, default: 0 },
  outstandingBalance: { type: Number, default: 0 },
  paymentMethod: { type: String, default: 'Cash' },
  verificationStatus: { type: String, enum: ['Confirmed', 'Pending Verification', 'Rejected', 'N/A'], default: 'N/A' },
  note: String,
  status: { type: String, enum: ['Draft', 'Paid', 'Partial', 'Unpaid', 'Overdue', 'Cancelled', 'PAID', 'PARTIAL', 'UNPAID'], default: 'Unpaid' },
  isLocked: { type: Boolean, default: false },
  isCarryForward: { type: Boolean, default: false },
  carryForwardBatchId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeeCarryForwardBatch', default: null },
  cancelledAt: { type: Date, default: null },
  cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  cancellationReason: { type: String, default: '' },
  adjustmentHistory: [{
    type: { type: String }, // 'DISCOUNT' | 'FINE' | 'WAIVER' | 'CREDIT_APPLIED' | 'REVERSAL' | 'ADJUSTMENT'
    amount: { type: Number, default: 0 },
    reason: { type: String, default: '' },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    performedByName: { type: String, default: '' },
    date: { type: Date, default: Date.now }
  }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByName: { type: String, default: '' },
  date: { type: mongoose.Schema.Types.Mixed, default: Date.now } 
}, { timestamps: true });

// Indexes for fast invoice lookups, status filtering, and fee sync
feesInvoiceSchema.index({ studentId: 1, status: 1 });
feesInvoiceSchema.index({ admissionNo: 1, billingMonth: 1 });
feesInvoiceSchema.index({ status: 1, dueDate: 1 });
feesInvoiceSchema.index({ challanNo: 1 });
feesInvoiceSchema.index({ className: 1, section: 1 });
feesInvoiceSchema.index({ createdAt: -1 });

export const FeesInvoice = mongoose.models.FeesInvoice || mongoose.model('FeesInvoice', feesInvoiceSchema);

// Payroll Schema
const payrollSchema = new mongoose.Schema({
  staffId: { type: String, required: true },
  staffNo: String,
  staffName: String,
  role: String,
  department: String,
  designation: String,
  month: String,
  year: String,
  basicSalary: Number,
  allowances: Number,
  deductions: Number,
  netSalary: Number,
  status: { type: String, default: 'Paid' },
  payDate: Date,
  paymentMethod: { type: String, default: 'Bank Transfer' },
  transactionRef: String
}, { timestamps: true });

export const Payroll = mongoose.models.Payroll || mongoose.model('Payroll', payrollSchema);

// Staff Attendance Schema
const staffAttendanceSchema = new mongoose.Schema({
  staffId: { type: String, required: true },
  staffNo: String,
  name: String,
  role: String,
  department: String,
  designation: String,
  date: { type: Date, default: Date.now },
  status: { type: String, default: 'Present' },
  note: String,
  remarks: String
}, { timestamps: true });

export const StaffAttendance = mongoose.models.StaffAttendance || mongoose.model('StaffAttendance', staffAttendanceSchema);

// Bank Payment Schema
const bankPaymentSchema = new mongoose.Schema({ 
  studentName: { type: String, required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', index: true },
  admissionNo: { type: String, default: '', index: true },
  className: String,
  section: String,
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesInvoice', default: null },
  invoiceNo: { type: String, default: '' },
  billingMonth: { type: String, default: '' },
  bankAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount', default: null },
  date: { type: Date, default: Date.now }, 
  depositDate: { type: Date, default: null },
  amount: { type: Number, required: true }, 
  transactionId: { type: String, default: '', trim: true },
  bankName: { type: String, default: '' },
  note: { type: String, default: '' },
  file: { type: String, default: '' },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected', 'Reversed'], default: 'Pending', index: true },
  rejectionReason: { type: String, default: '' },
  reversalReason: { type: String, default: '' },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  verifiedByName: { type: String, default: '' },
  verifiedAt: { type: Date, default: null },
  reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reversedAt: { type: Date, default: null },
  feePaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeePayment', default: null },
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeePayment', default: null },
  receiptId: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentReceipt', default: null },
  receiptNo: { type: String, default: '' },
  allocationStatus: {
    type: String,
    enum: ['Unallocated', 'Allocated', 'Partially Allocated', 'Advance Credit', 'Historical Reconciled', 'Reversed'],
    default: 'Unallocated'
  },
  allocatedAmount: { type: Number, default: 0 },
  advanceAmount: { type: Number, default: 0 },
  alreadyCountedInInvoice: { type: Boolean, default: false }
}, { timestamps: true });

export const BankPayment = mongoose.models.BankPayment || mongoose.model('BankPayment', bankPaymentSchema);

// Exam Schedule Schema
const examScheduleSchema = new mongoose.Schema({
  examId: String,
  examName: String,
  classId: String,
  className: String,
  sectionId: String,
  sectionName: String,
  scheduleItems: [{
    subjectId: String,
    subjectName: String,
    date: String,
    startTime: String,
    endTime: String,
    room: String,
    totalMarks: Number,
    passingMarks: Number,
    invigilator: String
  }]
}, { timestamps: true });

export const ExamSchedule = mongoose.models.ExamSchedule || mongoose.model('ExamSchedule', examScheduleSchema);

// Online Exam Schema
const onlineExamSchema = new mongoose.Schema({
  title: { type: String, required: true },
  examCode: { type: String, unique: true, sparse: true },
  classId: String,
  className: String,
  subjectId: String,
  subjectName: String,
  date: Date,
  duration: { type: Number, default: 30 },
  totalMarks: { type: Number, default: 100 },
  minPercentage: { type: Number, default: 50 },
  status: { type: String, enum: ['Draft', 'Active', 'Completed', 'Closed'], default: 'Active' },
  questions: [{
    question: String,
    optionA: String,
    optionB: String,
    optionC: String,
    optionD: String,
    correctAnswer: String,
    marks: Number
  }]
}, { timestamps: true });

export const OnlineExam = mongoose.models.OnlineExam || mongoose.model('OnlineExam', onlineExamSchema);

// ClassRoom Schema
const classRoomSchema = new mongoose.Schema({
  roomNo: { type: String, required: true },
  capacity: { type: Number, required: true }
}, { timestamps: true });
export const ClassRoom = mongoose.models.ClassRoom || mongoose.model('ClassRoom', classRoomSchema);

// ClassTeacher Schema
const classTeacherSchema = new mongoose.Schema({
  className: { type: String, required: true },
  section: { type: String, required: true },
  teacher: { type: String, required: true },
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' }
}, { timestamps: true });
classTeacherSchema.index({ className: 1, section: 1 });
export const ClassTeacher = mongoose.models.ClassTeacher || mongoose.model('ClassTeacher', classTeacherSchema);

// AssignSubject Schema
const assignSubjectSchema = new mongoose.Schema({
  className: { type: String, required: true },
  section: { type: String, required: true },
  subject: { type: String, required: true },
  teacher: { type: String, required: true },
  type: { type: String, enum: ['Theory', 'Practical', 'Both'], default: 'Theory' }
}, { timestamps: true });
assignSubjectSchema.index({ className: 1, section: 1, subject: 1 });
export const AssignSubject = mongoose.models.AssignSubject || mongoose.model('AssignSubject', assignSubjectSchema);

// AI Conversation Schema
const aiConversationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false, index: true },
  title: { type: String, default: 'New Conversation', trim: true },
  role: { type: String, default: 'User' },
  pinned: { type: Boolean, default: false }
}, { timestamps: true });
export const AIConversation = mongoose.models.AIConversation || mongoose.model('AIConversation', aiConversationSchema);

// AI Message Schema
const aiMessageSchema = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'AIConversation', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false, index: true },
  role: { type: String, enum: ['user', 'assistant', 'system', 'tool'], required: true },
  content: { type: String, required: true },
  navAction: {
    route: { type: String },
    label: { type: String },
    description: { type: String }
  },
  dataCard: {
    type: { type: String },
    data: { type: mongoose.Schema.Types.Mixed }
  }
}, { timestamps: true });
export const AIMessage = mongoose.models.AIMessage || mongoose.model('AIMessage', aiMessageSchema);

// Study Material / Content Submission Sub-Schema
const contentSubmissionSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  studentName: { type: String, required: true },
  rollNo: { type: String, default: '' },
  submittedAt: { type: Date, default: Date.now },
  fileUrl: { type: String, default: '' },
  fileName: { type: String, default: '' },
  fileSize: { type: String, default: '' },
  remarks: { type: String, default: '' },
  status: { type: String, enum: ['Submitted', 'Graded', 'Needs Revision', 'Late'], default: 'Submitted' },
  marksObtained: { type: Number, default: 0 },
  totalMarks: { type: Number, default: 100 },
  teacherFeedback: { type: String, default: '' },
  gradedAt: { type: Date },
  gradedBy: { type: String, default: '' }
}, { timestamps: true });

// Study Material / Content Schema
const contentSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  contentType: { 
    type: String, 
    required: true, 
    enum: ['Assignment', 'Syllabus', 'Other Download', 'Study Material'],
    default: 'Assignment' 
  },
  description: { type: String, default: '' },
  availableFor: { type: String, default: 'Student' },
  availAdmin: { type: Boolean, default: false },
  availStudent: { type: Boolean, default: true },
  className: { type: String, default: 'All' },
  section: { type: String, default: 'All' },
  subject: { type: String, default: 'General' },
  academicSession: { type: String, default: '2026-2027' },
  publishDate: { type: Date, default: Date.now },
  dueDate: { type: Date },
  status: { type: String, enum: ['Published', 'Draft', 'Archived'], default: 'Published' },
  fileUrl: { type: String, default: '' },
  fileName: { type: String, default: '' },
  fileType: { type: String, default: 'pdf' },
  fileSize: { type: String, default: '' },
  sourceUrl: { type: String, default: '' },
  youtubeLink: { type: String, default: '' },
  category: { 
    type: String, 
    default: 'General',
    enum: [
      'General', 
      'Lecture Notes', 
      'Lab Manual', 
      'Reading Materials', 
      'Reference Documents', 
      'Forms & Templates', 
      'Practical Guides', 
      'Notices', 
      'Course Outline',
      'Other'
    ]
  },
  version: { type: String, default: '1.0' },
  totalMarks: { type: Number, default: 100 },
  passingMarks: { type: Number, default: 50 },
  downloadsCount: { type: Number, default: 0 },
  viewsCount: { type: Number, default: 0 },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  uploaderName: { type: String, default: 'Academic Coordinator' },
  submissions: [contentSubmissionSchema]
}, { timestamps: true });

contentSchema.index({ contentType: 1, status: 1, publishDate: -1 });
contentSchema.index({ className: 1, section: 1 });
export const Content = mongoose.models.Content || mongoose.model('Content', contentSchema);

// ==========================================
// INVENTORY MODULE SCHEMAS
// ==========================================

// 1. Item Category Schema
const itemCategorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  code: { type: String, trim: true },
  description: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
}, { timestamps: true });
itemCategorySchema.index({ status: 1 });
export const ItemCategory = mongoose.models.ItemCategory || mongoose.model('ItemCategory', itemCategorySchema);

// 2. Item Store (Warehouse / Storage room) Schema
const itemStoreSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  code: { type: String, trim: true },
  location: { type: String, required: true, trim: true },
  managerName: { type: String, default: 'Store Officer' },
  managerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff' },
  contactNumber: { type: String, default: '' },
  description: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
}, { timestamps: true });
itemStoreSchema.index({ status: 1 });
export const ItemStore = mongoose.models.ItemStore || mongoose.model('ItemStore', itemStoreSchema);

// 3. Supplier (Vendor) Schema
const supplierSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, trim: true, unique: true },
  contactPerson: { type: String, default: '' },
  phone: { type: String, required: true, trim: true },
  email: { type: String, trim: true, lowercase: true, default: '' },
  address: { type: String, default: '' },
  city: { type: String, default: 'Lahore' },
  companyName: { type: String, default: '' },
  taxNumber: { type: String, default: '' },
  paymentTerms: { type: String, default: 'Net 30' },
  notes: { type: String, default: '' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
}, { timestamps: true });
supplierSchema.index({ name: 1 });
supplierSchema.index({ status: 1 });
export const Supplier = mongoose.models.Supplier || mongoose.model('Supplier', supplierSchema);

// 4. Inventory Item Schema
const storeStockSubSchema = new mongoose.Schema({
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'ItemStore', required: true },
  storeName: { type: String, required: true },
  quantity: { type: Number, default: 0 },
}, { _id: false });

const inventoryItemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true, unique: true },
  barcode: { type: String, trim: true, default: '' },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'ItemCategory', required: true },
  categoryName: { type: String, required: true },
  unit: { type: String, required: true, default: 'Pcs' },
  description: { type: String, default: '' },
  minStock: { type: Number, default: 10 },
  unitCost: { type: Number, default: 0 },
  sellingPrice: { type: Number, default: 0 },
  totalStock: { type: Number, default: 0 },
  storeStock: [storeStockSubSchema],
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
}, { timestamps: true });
inventoryItemSchema.index({ name: 1 });
inventoryItemSchema.index({ categoryId: 1 });
inventoryItemSchema.index({ status: 1 });
export const InventoryItem = mongoose.models.InventoryItem || mongoose.model('InventoryItem', inventoryItemSchema);

// 5. Stock Movement Ledger Schema
const stockMovementSchema = new mongoose.Schema({
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryItem', required: true, index: true },
  itemName: { type: String, required: true },
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'ItemStore', required: true, index: true },
  storeName: { type: String, required: true },
  transactionType: { 
    type: String, 
    required: true, 
    enum: ['RECEIVE', 'SELL', 'ISSUE', 'RETURN', 'REVERSAL', 'ADJUSTMENT'] 
  },
  referenceType: { 
    type: String, 
    enum: ['ItemReceive', 'ItemSell', 'ItemIssue', 'Manual'],
    default: 'Manual' 
  },
  referenceId: { type: mongoose.Schema.Types.ObjectId, index: true },
  referenceNo: { type: String },
  quantityIn: { type: Number, default: 0 },
  quantityOut: { type: Number, default: 0 },
  netQuantity: { type: Number, required: true }, // positive for in, negative for out
  balanceAfter: { type: Number, default: 0 },
  unitCost: { type: Number, default: 0 },
  totalValue: { type: Number, default: 0 },
  date: { type: Date, default: Date.now },
  performedBy: { type: String, default: 'Store Officer' },
  remarks: { type: String, default: '' }
}, { timestamps: true });
stockMovementSchema.index({ itemId: 1, storeId: 1, date: -1 });
stockMovementSchema.index({ referenceNo: 1 });
export const StockMovement = mongoose.models.StockMovement || mongoose.model('StockMovement', stockMovementSchema);

// 6. Item Receive (GRN) Schema
const receiveItemRowSchema = new mongoose.Schema({
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  itemName: { type: String, required: true },
  itemCode: { type: String, default: '' },
  unit: { type: String, default: 'Pcs' },
  orderedQuantity: { type: Number, default: 0 },
  receivedQuantity: { type: Number, required: true, min: 1 },
  unitCost: { type: Number, required: true, min: 0 },
  discount: { type: Number, default: 0 },
  lineTotal: { type: Number, required: true, min: 0 }
}, { _id: false });

const itemReceiveSchema = new mongoose.Schema({
  receiptNo: { type: String, required: true, unique: true },
  date: { type: Date, default: Date.now },
  supplierId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true },
  supplierName: { type: String, required: true },
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'ItemStore', required: true },
  storeName: { type: String, required: true },
  supplierInvoiceNo: { type: String, default: '' },
  referenceNo: { type: String, default: '' },
  receivedByName: { type: String, default: 'Store Officer' },
  receivedById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  items: [receiveItemRowSchema],
  subtotal: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  grandTotal: { type: Number, default: 0 },
  totalItems: { type: Number, default: 0 },
  totalQuantity: { type: Number, default: 0 },
  status: { type: String, enum: ['Draft', 'Posted', 'Cancelled', 'Reversed'], default: 'Posted' },
  reversalReason: { type: String, default: '' },
  notes: { type: String, default: '' }
}, { timestamps: true });
itemReceiveSchema.index({ supplierId: 1 });
itemReceiveSchema.index({ storeId: 1 });
itemReceiveSchema.index({ date: -1 });
export const ItemReceive = mongoose.models.ItemReceive || mongoose.model('ItemReceive', itemReceiveSchema);

// 7. Item Sell Schema
const sellItemRowSchema = new mongoose.Schema({
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  itemName: { type: String, required: true },
  itemCode: { type: String, default: '' },
  unit: { type: String, default: 'Pcs' },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 },
  discount: { type: Number, default: 0 },
  lineTotal: { type: Number, required: true, min: 0 }
}, { _id: false });

const itemSellSchema = new mongoose.Schema({
  invoiceNo: { type: String, required: true, unique: true },
  date: { type: Date, default: Date.now },
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'ItemStore', required: true },
  storeName: { type: String, required: true },
  customerType: { 
    type: String, 
    enum: ['Student', 'Staff', 'Walk-in / External', 'Other'],
    default: 'Student' 
  },
  customerId: { type: mongoose.Schema.Types.ObjectId },
  customerName: { type: String, required: true },
  customerContact: { type: String, default: '' },
  paymentMethod: { 
    type: String, 
    enum: ['Cash', 'Bank Transfer', 'Cheque', 'On Account'],
    default: 'Cash' 
  },
  referenceNo: { type: String, default: '' },
  items: [sellItemRowSchema],
  subtotal: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  grandTotal: { type: Number, default: 0 },
  paidAmount: { type: Number, default: 0 },
  totalItems: { type: Number, default: 0 },
  totalQuantity: { type: Number, default: 0 },
  status: { type: String, enum: ['Draft', 'Posted', 'Cancelled', 'Reversed'], default: 'Posted' },
  reversalReason: { type: String, default: '' },
  soldByName: { type: String, default: 'Store Officer' },
  notes: { type: String, default: '' }
}, { timestamps: true });
itemSellSchema.index({ storeId: 1 });
itemSellSchema.index({ date: -1 });
export const ItemSell = mongoose.models.ItemSell || mongoose.model('ItemSell', itemSellSchema);

// 8. Item Issue (Requisition / Distribution) Schema
const issueItemRowSchema = new mongoose.Schema({
  itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  itemName: { type: String, required: true },
  itemCode: { type: String, default: '' },
  unit: { type: String, default: 'Pcs' },
  quantity: { type: Number, required: true, min: 1 },
  condition: { type: String, default: 'Good / New' },
  returnedQuantity: { type: Number, default: 0 },
  remarks: { type: String, default: '' }
}, { _id: false });

const itemIssueSchema = new mongoose.Schema({
  issueNo: { type: String, required: true, unique: true },
  date: { type: Date, default: Date.now },
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'ItemStore', required: true },
  storeName: { type: String, required: true },
  recipientType: { 
    type: String, 
    enum: ['Student', 'Teacher', 'Staff', 'Department'],
    required: true 
  },
  recipientId: { type: mongoose.Schema.Types.ObjectId },
  recipientName: { type: String, required: true },
  department: { type: String, default: '' },
  purpose: { type: String, default: 'Educational / Campus Use' },
  issuedByName: { type: String, default: 'Store Incharge' },
  issuedById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  items: [issueItemRowSchema],
  totalItems: { type: Number, default: 0 },
  totalQuantity: { type: Number, default: 0 },
  status: { 
    type: String, 
    enum: ['Issued', 'Partially Returned', 'Fully Returned', 'Cancelled'],
    default: 'Issued' 
  },
  notes: { type: String, default: '' }
}, { timestamps: true });
itemIssueSchema.index({ storeId: 1 });
itemIssueSchema.index({ recipientType: 1 });
itemIssueSchema.index({ date: -1 });
export const ItemIssue = mongoose.models.ItemIssue || mongoose.model('ItemIssue', itemIssueSchema);

// --- DEPARTMENT ---
const departmentSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, default: '', trim: true, uppercase: true },
  description: { type: String, default: '', trim: true }
}, { timestamps: true });
export const Department = mongoose.models.Department || mongoose.model('Department', departmentSchema);

// --- DESIGNATION ---
const designationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, default: '', trim: true, uppercase: true },
  departmentId: { type: String, default: '' },
  department: { type: String, default: '', trim: true },
  departmentCode: { type: String, default: '', trim: true, uppercase: true },
  description: { type: String, default: '', trim: true }
}, { timestamps: true });
export const Designation = mongoose.models.Designation || mongoose.model('Designation', designationSchema);

// --- FEES GROUP ---
const feesGroupSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, trim: true, uppercase: true, unique: true, sparse: true },
  description: { type: String, default: '', trim: true },
  isActive: { type: Boolean, default: true, index: true },
  sortOrder: { type: Number, default: 0 }
}, { timestamps: true });
export const FeesGroup = mongoose.models.FeesGroup || mongoose.model('FeesGroup', feesGroupSchema);

// --- FEES TYPE ---
const feesTypeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, trim: true, uppercase: true, unique: true, sparse: true },
  feesGroup: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesGroup', required: true },
  billingFrequency: {
    type: String,
    enum: ['One Time', 'Monthly', 'Quarterly', 'Semester Wise', 'Annual', 'Custom'],
    default: 'Monthly'
  },
  isRecurring: { type: Boolean, default: true },
  defaultAmount: { type: Number, default: 0, min: 0 },
  isActive: { type: Boolean, default: true, index: true },
  description: { type: String, default: '', trim: true }
}, { timestamps: true });
export const FeesType = mongoose.models.FeesType || mongoose.model('FeesType', feesTypeSchema);

// --- ADMISSION QUERY ---
const admissionQuerySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: '' },
  source: { type: String, trim: true, default: '' },
  status: { type: String, default: 'Interested' },
  queryDate: { type: Date, default: Date.now },
  lastFollowUpDate: { type: Date },
  nextFollowUpDate: { type: Date },
  notes: { type: String, default: '' }
}, { timestamps: true });
export const AdmissionQuery = mongoose.models.AdmissionQuery || mongoose.model('AdmissionQuery', admissionQuerySchema);

// --- ADMIN SETUP ---
const adminSetupSchema = new mongoose.Schema({
  type: { type: String, required: true, trim: true, index: true },
  name: { type: String, required: true, trim: true, index: true },
  description: { type: String, default: '', trim: true },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
  isSystem: { type: Boolean, default: false }
}, { timestamps: true });
export const AdminSetup = mongoose.models.AdminSetup || mongoose.model('AdminSetup', adminSetupSchema);

// --- VISITOR BOOK ---
const visitorSchema = new mongoose.Schema({
  visitorName: { type: String, trim: true },
  name: { type: String, trim: true },
  phone: { type: String, trim: true },
  visitorType: { type: String, default: 'Parent' },
  purpose: { type: String, default: '' },
  personToMeet: { type: String, default: '' },
  idCardNo: { type: String, default: '' },
  noOfPerson: { type: Number, default: 1 },
  date: { type: String },
  inTime: { type: String },
  outTime: { type: String },
  note: { type: String, default: '' },
  file: { type: String, default: '' }
}, { timestamps: true, strict: false });
export const Visitor = mongoose.models.Visitor || mongoose.model('Visitor', visitorSchema);

// --- COMPLAINT ---
const complaintSchema = new mongoose.Schema({
  complaintId: { type: String, trim: true },
  complaintType: { type: String, default: 'General' },
  complaintSource: { type: String, default: 'Parent' },
  complaintBy: { type: String, default: '' },
  complainantName: { type: String, default: '' },
  phone: { type: String, default: '' },
  date: { type: String },
  complaintDate: { type: Date, default: Date.now },
  description: { type: String, default: '' },
  actionTaken: { type: String, default: '' },
  assignedTo: { type: String, default: '' },
  status: { type: String, default: 'Pending' }
}, { timestamps: true, strict: false });
export const Complaint = mongoose.models.Complaint || mongoose.model('Complaint', complaintSchema);

// --- PHONE CALL LOG ---
const phoneCallLogSchema = new mongoose.Schema({
  name: { type: String, trim: true },
  phone: { type: String, trim: true },
  callType: { type: String, default: 'Incoming' },
  callDuration: { type: String, default: '' },
  date: { type: String },
  followUpDate: { type: String },
  note: { type: String, default: '' },
  description: { type: String, default: '' }
}, { timestamps: true, strict: false });
export const PhoneCallLog = mongoose.models.PhoneCallLog || mongoose.model('PhoneCallLog', phoneCallLogSchema);

// --- POSTAL DISPATCH ---
const postalDispatchSchema = new mongoose.Schema({
  toTitle: { type: String, trim: true },
  referenceNo: { type: String, trim: true },
  address: { type: String, default: '' },
  note: { type: String, default: '' },
  fromTitle: { type: String, default: '' },
  date: { type: String },
  postalType: { type: String, default: 'Dispatch' }
}, { timestamps: true, strict: false });
export const PostalDispatch = mongoose.models.PostalDispatch || mongoose.model('PostalDispatch', postalDispatchSchema);

// --- POSTAL RECEIVE ---
const postalReceiveSchema = new mongoose.Schema({
  fromTitle: { type: String, trim: true },
  referenceNo: { type: String, trim: true },
  address: { type: String, default: '' },
  note: { type: String, default: '' },
  toTitle: { type: String, default: '' },
  date: { type: String },
  postalType: { type: String, default: 'Receive' }
}, { timestamps: true, strict: false });
export const PostalReceive = mongoose.models.PostalReceive || mongoose.model('PostalReceive', postalReceiveSchema);

// --- HOMEWORK ---
const homeworkSchema = new mongoose.Schema({
  title: { type: String, trim: true, default: '' },
  className: { type: String, required: true },
  section: { type: String, default: 'All' },
  subject: { type: String, required: true },
  homeworkDate: { type: Date, default: Date.now },
  submissionDate: { type: Date },
  marks: { type: Number, default: 0 },
  file: { type: String, default: '' },
  fileData: { type: String, default: '' },
  fileName: { type: String, default: '' },
  fileMimeType: { type: String, default: '' },
  fileSize: { type: Number, default: 0 },
  description: { type: String, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  completedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  evaluations: [{
    studentId: { type: String },
    studentName: { type: String },
    admissionNo: { type: String },
    rollNo: { type: String },
    status: { type: String, default: 'Submitted' },
    marksObtained: { type: Number, default: 0 },
    teacherRemarks: { type: String, default: '' },
    evaluatedAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true, strict: false });

// Indexes for homework queries by class and schedule
homeworkSchema.index({ className: 1, section: 1, homeworkDate: -1 });
homeworkSchema.index({ submissionDate: 1 });

export const Homework = mongoose.models.Homework || mongoose.model('Homework', homeworkSchema);

// --- BEHAVIOUR ---
const behaviourIncidentSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  point: { type: Number, required: true, default: 0 },
  pointType: { type: String, enum: ['positive', 'negative'], default: 'positive' },
  description: { type: String, trim: true, default: '' },
  status: { type: String, default: 'active' }
}, { timestamps: true, strict: false });
export const BehaviourIncident = mongoose.models.BehaviourIncident || mongoose.model('BehaviourIncident', behaviourIncidentSchema);

const assignedIncidentSchema = new mongoose.Schema({
  studentId: { type: String, required: true },
  studentName: { type: String, required: true },
  admissionNo: { type: String, required: true },
  className: { type: String, required: true },
  section: { type: String, required: true },
  incidentId: { type: mongoose.Schema.Types.ObjectId, ref: 'BehaviourIncident' },
  incidentTitle: { type: String, required: true },
  point: { type: Number, required: true },
  pointType: { type: String, enum: ['positive', 'negative'], default: 'positive' },
  incidentDate: { type: String, required: true },
  assignedBy: { type: String, default: 'School Administration' },
  remarks: { type: String, default: '' }
}, { timestamps: true, strict: false });
export const AssignedIncident = mongoose.models.AssignedIncident || mongoose.model('AssignedIncident', assignedIncidentSchema);

const behaviourSettingSchema = new mongoose.Schema({
  schoolId: { type: String, default: 'default' },
  commentOption: { type: String, default: 'Optional' },
  viewOption: { type: String, default: 'Student & Parent' },
  viewIncidentInStudentPortal: { type: Boolean, default: true },
  viewIncidentInParentPortal: { type: Boolean, default: true },
  viewIncidentInTeacherPortal: { type: Boolean, default: true },
  notifyParentsOnNegative: { type: Boolean, default: true },
  warningLetterThreshold: { type: Number, default: -15 },
  awardCertificateThreshold: { type: Number, default: 30 }
}, { timestamps: true, strict: false });
export const BehaviourSetting = mongoose.models.BehaviourSetting || mongoose.model('BehaviourSetting', behaviourSettingSchema);

// --- CLASS ROUTINE & TIMETABLE ---
const classRoutineSchema = new mongoose.Schema({
  className: { type: String, required: true },
  sectionName: { type: String, required: true },
  subject: { type: String, required: true },
  teacher: { type: String, default: '' },
  day: { type: String, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  room: { type: String, default: '' },
  isLab: { type: Boolean, default: false },
  labId: { type: String, default: '' },
  labName: { type: String, default: '' },
  batch: { type: String, default: 'All Students' },
  capacityAllocated: { type: Number, default: 0 },
  topic: { type: String, default: '' },
  status: { type: String, default: 'Scheduled' },
  recurrence: { type: String, default: 'Weekly' },
  notes: { type: String, default: '' }
}, { timestamps: true, strict: false });
export const ClassRoutine = mongoose.models.ClassRoutine || mongoose.model('ClassRoutine', classRoutineSchema);

// --- LESSON & TOPIC ---
const lessonSchema = new mongoose.Schema({
  class: { type: String, required: true },
  subject: { type: String, required: true },
  lesson: { type: String, required: true }
}, { timestamps: true, strict: false });
export const Lesson = mongoose.models.Lesson || mongoose.model('Lesson', lessonSchema);

const topicSchema = new mongoose.Schema({
  class: { type: String, required: true },
  section: { type: String, required: true },
  subject: { type: String, required: true },
  lesson: { type: String, required: true },
  topic: { type: String, required: true }
}, { timestamps: true, strict: false });
export const Topic = mongoose.models.Topic || mongoose.model('Topic', topicSchema);

// --- LABORATORIES & PRACTICALS ---
const labSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, trim: true },
  category: { type: String, default: 'General' },
  campus: { type: String, default: 'Main Campus' },
  building: { type: String, default: '' },
  floor: { type: String, default: '' },
  roomNumber: { type: String, default: '' },
  capacity: { type: Number, default: 30 },
  inCharge: { type: String, default: '' },
  assistant: { type: String, default: '' },
  status: { type: String, default: 'Active' },
  description: { type: String, default: '' }
}, { timestamps: true, strict: false });
export const Lab = mongoose.models.Lab || mongoose.model('Lab', labSchema);

const labEquipmentSchema = new mongoose.Schema({
  name: { type: String, required: true },
  lab: { type: String, required: true },
  category: { type: String, default: 'General' },
  quantity: { type: Number, default: 1 },
  availableQty: { type: Number, default: 1 },
  condition: { type: String, default: 'Good' },
  status: { type: String, default: 'Available' },
  purchaseCost: { type: String, default: '0' }
}, { timestamps: true, strict: false });
export const LabEquipment = mongoose.models.LabEquipment || mongoose.model('LabEquipment', labEquipmentSchema);

const labMaintenanceSchema = new mongoose.Schema({
  labName: { type: String, required: true },
  equipmentName: { type: String, default: '' },
  description: { type: String, default: '' },
  costIncurred: { type: Number, default: 0 },
  status: { type: String, default: 'Open' }
}, { timestamps: true, strict: false });
export const LabMaintenance = mongoose.models.LabMaintenance || mongoose.model('LabMaintenance', labMaintenanceSchema);

const labConsumableSchema = new mongoose.Schema({
  name: { type: String, required: true },
  lab: { type: String, default: '' },
  category: { type: String, default: 'General' },
  unit: { type: String, default: 'Units' },
  inStock: { type: Number, default: 0 },
  consumedQty: { type: Number, default: 0 },
  status: { type: String, default: 'Normal' }
}, { timestamps: true, strict: false });
export const LabConsumable = mongoose.models.LabConsumable || mongoose.model('LabConsumable', labConsumableSchema);

const labPracticalSchema = new mongoose.Schema({
  title: { type: String, required: true },
  lab: { type: String, default: '' },
  classSemester: { type: String, default: '' },
  subject: { type: String, default: '' },
  totalMarks: { type: Number, default: 10 },
  attendanceCount: { type: String, default: '0%' },
  status: { type: String, default: 'Conducted' }
}, { timestamps: true, strict: false });
export const LabPractical = mongoose.models.LabPractical || mongoose.model('LabPractical', labPracticalSchema);

// --- LEAVE & LEAVE TYPE ---
const leaveSchema = new mongoose.Schema({
  staffId: { type: String },
  leaveTypeId: { type: String },
  fromDate: { type: Date },
  toDate: { type: Date },
  reason: { type: String },
  status: { type: String, default: 'pending' },
  approvedBy: { type: String },
  remarks: { type: String }
}, { timestamps: true, strict: false });
export const Leave = mongoose.models.Leave || mongoose.model('Leave', leaveSchema);

const leaveTypeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  days: { type: Number, default: 0 }
}, { timestamps: true, strict: false });
export const LeaveType = mongoose.models.LeaveType || mongoose.model('LeaveType', leaveTypeSchema);

const leaveDefineSchema = new mongoose.Schema({
  role: { type: String, required: true },
  leaveType: { type: String, required: true },
  days: { type: Number, default: 0 }
}, { timestamps: true, strict: false });
export const LeaveDefine = mongoose.models.LeaveDefine || mongoose.model('LeaveDefine', leaveDefineSchema);

// --- ROLE ---
const roleSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  type: { type: String, default: 'Custom' },
  permissions: { type: [String], default: [] }
}, { timestamps: true, strict: false });
export const Role = mongoose.models.Role || mongoose.model('Role', roleSchema);

// --- PAYMENT & SUBSCRIPTION ---
const paymentRecordSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  schoolName: { type: String },
  adminName: { type: String },
  adminEmail: { type: String },
  provider: { type: String, default: 'Safepay' },
  providerTransactionId: { type: String },
  providerReference: { type: String },
  plan: { type: String, default: 'Professional' },
  amount: { type: Number, default: 0 },
  currency: { type: String, default: 'PKR' },
  status: { type: String, default: 'completed' },
  paidAt: { type: Date, default: Date.now }
}, { timestamps: true, strict: false });
export const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentRecordSchema);

const subscriptionRecordSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  schoolName: { type: String },
  adminEmail: { type: String },
  plan: { type: String, default: 'Professional' },
  status: { type: String, default: 'active' },
  studentQuota: { type: Number, default: 200 },
  currentPeriodStart: { type: Date, default: Date.now },
  currentPeriodEnd: { type: Date }
}, { timestamps: true, strict: false });
export const Subscription = mongoose.models.Subscription || mongoose.model('Subscription', subscriptionRecordSchema);

// --- LIBRARY MODULE SCHEMAS ---
const bookCategorySchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: { type: String, default: '' }
}, { timestamps: true });
export const BookCategory = mongoose.models.BookCategory || mongoose.model('BookCategory', bookCategorySchema);

const bookSchema = new mongoose.Schema({
  title: { type: String, required: true },
  categoryId: { type: String, default: '' },
  category: { type: String, default: '' },
  subject: { type: String, default: '' },
  className: { type: String, default: '' },
  bookNo: { type: String, default: '' },
  isbnNo: { type: String, default: '' },
  publisher: { type: String, default: '' },
  author: { type: String, default: '' },
  rackNo: { type: String, default: '' },
  quantity: { type: Number, default: 1 },
  price: { type: Number, default: 0 },
  description: { type: String, default: '' },
  hasDigitalTextbook: { type: Boolean, default: false },
  digitalTextbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'DigitalTextbook', default: null }
}, { timestamps: true });
export const Book = mongoose.models.Book || mongoose.model('Book', bookSchema);

const issueBookSchema = new mongoose.Schema({
  bookId: { type: String, required: true },
  memberId: { type: String, required: true },
  issueDate: { type: Date, default: Date.now },
  dueDate: { type: Date },
  returnDate: { type: Date },
  status: { type: String, default: 'issued' },
  fine: { type: Number, default: 0 },
  note: { type: String, default: '' }
}, { timestamps: true });
export const IssueBook = mongoose.models.IssueBook || mongoose.model('IssueBook', issueBookSchema);

const libraryMemberSchema = new mongoose.Schema({
  name: { type: String, required: true },
  memberId: { type: String, default: '' },
  phone: { type: String, default: '' },
  email: { type: String, default: '' },
  address: { type: String, default: '' },
  memberType: { type: String, default: 'student' },
  membershipExpiry: { type: Date },
  status: { type: String, default: 'Active' }
}, { timestamps: true });
export const LibraryMember = mongoose.models.LibraryMember || mongoose.model('LibraryMember', libraryMemberSchema);

const librarySubjectSchema = new mongoose.Schema({
  name: { type: String, required: true },
  category: { type: String, default: '' },
  code: { type: String, default: '' },
  subjectCode: { type: String, default: '' }
}, { timestamps: true });
export const LibrarySubject = mongoose.models.LibrarySubject || mongoose.model('LibrarySubject', librarySubjectSchema);

// Transport Route Schema
const transportRouteSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  fare: { type: Number, default: 0 },
  description: { type: String, default: '' },
  stops: [{ name: String, lat: Number, lng: Number }],
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

export const TransportRoute = mongoose.models.TransportRoute || mongoose.model('TransportRoute', transportRouteSchema);

// Transport Vehicle Schema
const transportVehicleSchema = new mongoose.Schema({
  vehicleNo: { type: String, required: true, trim: true },
  type: { type: String, default: 'Bus' },
  capacity: { type: Number, default: 40 },
  driverName: { type: String, default: '' },
  driverPhone: { type: String, default: '' },
  routeId: { type: String, default: '' },
  routeTitle: { type: String, default: '' },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

export const TransportVehicle = mongoose.models.TransportVehicle || mongoose.model('TransportVehicle', transportVehicleSchema);

// Teacher Evaluation Schema
const teacherEvaluationSchema = new mongoose.Schema({
  teacherName: { type: String, required: true },
  staffId: { type: String, default: '' },
  subject: { type: String, default: '' },
  classSection: { type: String, default: '' },
  evaluatedBy: { type: String, default: 'Academic Coordinator' },
  score: { type: Number, default: 80 },
  date: { type: String, default: '' },
  approvedOn: { type: String, default: '' },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
  comment: { type: String, default: '' },
  criteria: [{
    name: { type: String },
    score: { type: Number, default: 8 },
    max: { type: Number, default: 10 }
  }]
}, { timestamps: true });

export const TeacherEvaluation = mongoose.models.TeacherEvaluation || mongoose.model('TeacherEvaluation', teacherEvaluationSchema);

// Financial Audit Log Schema
const financialAuditLogSchema = new mongoose.Schema({
  action: { type: String, required: true }, // e.g., 'FEE_COLLECTION', 'EXPENSE_CREATE', 'SALARY_PROCESS', 'DISCOUNT_APPLIED'
  module: { type: String, required: true }, // e.g., 'FEES', 'EXPENSES', 'PAYROLL'
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  performedByName: { type: String, default: 'Accountant' },
  performedByRole: { type: String, default: 'Accountant' },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  staffId: { type: String },
  referenceId: { type: String },
  amount: { type: Number, default: 0 },
  paymentMethod: { type: String },
  previousValues: { type: mongoose.Schema.Types.Mixed },
  newValues: { type: mongoose.Schema.Types.Mixed },
  notes: { type: String, default: '' },
  schoolId: { type: String, default: 'main-campus' }
}, { timestamps: true });

financialAuditLogSchema.index({ action: 1, createdAt: -1 });
financialAuditLogSchema.index({ module: 1, createdAt: -1 });

export const FinancialAuditLog = mongoose.models.FinancialAuditLog || mongoose.model('FinancialAuditLog', financialAuditLogSchema);

// Fee Discount / Fine / Waiver Schema
const feeDiscountSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  studentName: { type: String, required: true },
  admissionNo: { type: String },
  className: { type: String },
  section: { type: String },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesInvoice', default: null },
  invoiceNo: { type: String, default: '' },
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentFeeAssignment', default: null },
  itemType: { type: String, enum: ['Discount', 'Scholarship', 'Fine', 'FineWaiver'], default: 'Discount' },
  discountType: { type: String, enum: ['Fixed', 'Percentage'], default: 'Fixed' },
  percentageValue: { type: Number, default: 0 },
  category: { type: String, default: 'Manual Concession' },
  originalFee: { type: Number, required: true },
  discountAmount: { type: Number, required: true },
  finalFee: { type: Number, required: true },
  reason: { type: String, required: true },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Approved' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdByName: { type: String, default: 'Accountant' },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  approvedByName: { type: String },
  schoolId: { type: String, default: 'main-campus' }
}, { timestamps: true });

export const FeeDiscount = mongoose.models.FeeDiscount || mongoose.model('FeeDiscount', feeDiscountSchema);

// Accountant Invitation / Approval Schema
const accountantInvitationSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  email: { type: String, lowercase: true, trim: true },
  schoolName: { type: String, default: 'Main Campus' },
  isUsed: { type: Boolean, default: false },
  usedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  expiresAt: { type: Date }
}, { timestamps: true });

export const AccountantInvitation = mongoose.models.AccountantInvitation || mongoose.model('AccountantInvitation', accountantInvitationSchema);














// Dormitory Schemas
const dormitorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  type: { type: String, default: '' },
  address: { type: String, default: '' },
  intake: { type: Number, default: 0 },
  description: { type: String, default: '' }
}, { timestamps: true });
export const Dormitory = mongoose.models.Dormitory || mongoose.model('Dormitory', dormitorySchema);

const dormitoryRoomTypeSchema = new mongoose.Schema({
  roomType: { type: String, required: true, trim: true },
  description: { type: String, default: '' }
}, { timestamps: true });
export const DormitoryRoomType = mongoose.models.DormitoryRoomType || mongoose.model('DormitoryRoomType', dormitoryRoomTypeSchema);

const dormitoryRoomSchema = new mongoose.Schema({
  dormitoryId: { type: String, default: '' },
  roomNumber: { type: String, default: '' },
  roomType: { type: String, default: '' },
  numberOfBeds: { type: Number, default: 0 },
  costPerBed: { type: Number, default: 0 },
  description: { type: String, default: '' }
}, { timestamps: true });
export const DormitoryRoom = mongoose.models.DormitoryRoom || mongoose.model('DormitoryRoom', dormitoryRoomSchema);

// Examination Extension Schemas
const examAttendanceSchema = new mongoose.Schema({
  examId: String,
  classId: String,
  subjectId: String,
  sectionId: String,
  date: Date,
  records: { type: mongoose.Schema.Types.Mixed, default: [] }
}, { timestamps: true });
export const ExamAttendance = mongoose.models.ExamAttendance || mongoose.model('ExamAttendance', examAttendanceSchema);

const examGradeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  gpa: Number,
  percentFrom: Number,
  percentTo: Number,
  gpaFrom: Number,
  gpaTo: Number,
  description: { type: String, default: '' }
}, { timestamps: true });
export const ExamGrade = mongoose.models.ExamGrade || mongoose.model('ExamGrade', examGradeSchema);

const examSetupSchema = new mongoose.Schema({
  examSystemId: String,
  title: String,
  totalMark: Number,
  distributions: { type: Array, default: [] }
}, { timestamps: true });
export const ExamSetup = mongoose.models.ExamSetup || mongoose.model('ExamSetup', examSetupSchema);

const marksRegisterSchema = new mongoose.Schema({
  examId: String,
  classId: String,
  sectionId: String,
  subjectId: String,
  studentId: String,
  studentName: String,
  marks: Number,
  totalMarks: Number,
  grade: String,
  gpa: Number,
  remarks: String
}, { timestamps: true });
export const MarksRegister = mongoose.models.MarksRegister || mongoose.model('MarksRegister', marksRegisterSchema);

const onlineExamResultSchema = new mongoose.Schema({
  examId: { type: mongoose.Schema.Types.ObjectId, ref: 'OnlineExam', required: true },
  examTitle: { type: String, default: '' },
  subjectName: { type: String, default: '' },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  studentName: { type: String, default: '' },
  admissionNo: { type: String, default: '' },
  rollNo: { type: String, default: '' },
  className: { type: String, default: '' },
  section: { type: String, default: '' },
  answers: { type: Map, of: String },
  totalQuestions: { type: Number, default: 0 },
  correctCount: { type: Number, default: 0 },
  wrongCount: { type: Number, default: 0 },
  score: { type: Number, default: 0 },
  totalMarks: { type: Number, default: 0 },
  percentage: { type: Number, default: 0 },
  status: { type: String, enum: ['Passed', 'Failed'], default: 'Passed' },
  submittedAt: { type: Date, default: Date.now }
}, { timestamps: true });
export const OnlineExamResult = mongoose.models.OnlineExamResult || mongoose.model('OnlineExamResult', onlineExamResultSchema);

const questionGroupSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true }
}, { timestamps: true });
export const QuestionGroup = mongoose.models.QuestionGroup || mongoose.model('QuestionGroup', questionGroupSchema);

const questionBankSchema = new mongoose.Schema({
  questionGroupId: String,
  question: { type: String, required: true },
  optionA: String,
  optionB: String,
  optionC: String,
  optionD: String,
  correctAnswer: String,
  marks: Number,
  type: { type: String, default: 'mcq' }
}, { timestamps: true });
export const QuestionBank = mongoose.models.QuestionBank || mongoose.model('QuestionBank', questionBankSchema);

// Student Group & SMS Sending Time Schemas
const studentGroupSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' }
}, { timestamps: true });
export const StudentGroup = mongoose.models.StudentGroup || mongoose.model('StudentGroup', studentGroupSchema);

const smsSendingTimeSchema = new mongoose.Schema({
  title: { type: String, default: '' },
  time: { type: String, required: true },
  trigger: { type: String, default: 'Daily Schedule' },
  status: { type: String, default: 'Active' }
}, { timestamps: true });
export const SmsSendingTime = mongoose.models.SmsSendingTime || mongoose.model('SmsSendingTime', smsSendingTimeSchema);

// Transport Assign Vehicle Schema
const transportAssignVehicleSchema = new mongoose.Schema({
  routeId: { type: String, required: true },
  vehicleId: { type: String, required: true },
  routeTitle: String,
  fare: Number,
  vehicleNo: String,
  driverName: String,
  capacity: Number,
  contact: String
}, { timestamps: true });
export const TransportAssignVehicle = mongoose.models.TransportAssignVehicle || mongoose.model('TransportAssignVehicle', transportAssignVehicleSchema);

// Virtual Class Schema
const virtualClassSchema = new mongoose.Schema({
  topic: { type: String, required: true, trim: true },
  type: { type: String, enum: ['class', 'meeting'], default: 'class' },
  provider: { type: String, enum: ['gmeet', 'zoom', 'bbb', 'jitsi'], default: 'gmeet' },
  classVal: { type: String, trim: true, default: 'All Classes' },
  section: { type: String, trim: true, default: 'All Sections' },
  subject: { type: String, trim: true, default: 'General' },
  teacher: { type: String, required: true, trim: true },
  hostEmail: { type: String, trim: true },
  audience: { type: String, default: 'All Students' },
  date: { type: String, required: true },
  time: { type: String, required: true },
  duration: { type: Number, default: 45 },
  meetCode: { type: String, trim: true },
  roomUrl: { type: String, required: true, trim: true },
  status: { type: String, enum: ['Scheduled', 'Live', 'Completed', 'Cancelled'], default: 'Scheduled' },
  description: { type: String, trim: true },
  totalEnrolled: { type: Number, default: 30 },
  attendedCount: { type: Number, default: 0 },
  recordingUrl: { type: String, trim: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });
export const VirtualClass = mongoose.models.VirtualClass || mongoose.model('VirtualClass', virtualClassSchema);

// LMS Schemas
const lmsCategorySchema = new mongoose.Schema({
  name: String,
  description: { type: String, default: '' },
  parent: String,
  position: String,
  status: { type: String, default: 'Active' },
  icon: String,
  thumbnail: String
}, { timestamps: true });
export const LMSCategory = mongoose.models.LMSCategory || mongoose.model('LMSCategory', lmsCategorySchema);

const lmsCourseSchema = new mongoose.Schema({
  title: String,
  category: String,
  chapters: Number,
  price: Number,
  class: String,
  status: String,
  createdBy: String
}, { timestamps: true });
export const LMSCourse = mongoose.models.LMSCourse || mongoose.model('LMSCourse', lmsCourseSchema);

const lmsCourseLevelSchema = new mongoose.Schema({
  name: String,
  status: { type: Boolean, default: true }
}, { timestamps: true });
export const LMSCourseLevel = mongoose.models.LMSCourseLevel || mongoose.model('LMSCourseLevel', lmsCourseLevelSchema);

const lmsEnrollHistorySchema = new mongoose.Schema({
  course: String,
  student: String,
  paidAmount: Number,
  instructor: String,
  paymentMethod: String,
  purchaseDate: { type: Date, default: Date.now }
}, { timestamps: true });
export const LMSEnrollHistory = mongoose.models.LMSEnrollHistory || mongoose.model('LMSEnrollHistory', lmsEnrollHistorySchema);

const lmsFeesInvoiceSchema = new mongoose.Schema({
  student: String,
  amount: Number,
  waiver: Number,
  fine: Number,
  paid: Number,
  balance: Number,
  status: String,
  date: { type: Date, default: Date.now }
}, { timestamps: true });
export const LMSFeesInvoice = mongoose.models.LMSFeesInvoice || mongoose.model('LMSFeesInvoice', lmsFeesInvoiceSchema);

const lmsPurchaseLogSchema = new mongoose.Schema({
  studentName: String,
  date: { type: Date, default: Date.now },
  amount: Number,
  note: String,
  status: String
}, { timestamps: true });
export const LMSPurchaseLog = mongoose.models.LMSPurchaseLog || mongoose.model('LMSPurchaseLog', lmsPurchaseLogSchema);

// Download Center Schemas
const contentTypeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  icon: { type: String, default: 'FileText' }
}, { timestamps: true });
export const ContentType = mongoose.models.ContentType || mongoose.model('ContentType', contentTypeSchema);

const downloadContentSchema = new mongoose.Schema({
  title: { type: String, default: '' },
  fileName: { type: String, default: '' },
  contentType: { type: String, default: 'PDF Document' },
  fileSize: { type: String, default: '—' },
  youtubeLink: { type: String, default: '' },
  file: { type: String, default: '' },
  downloads: { type: Number, default: 0 },
  uploadedBy: { type: String, default: 'Admin' }
}, { timestamps: true });
export const DownloadContent = mongoose.models.DownloadContent || mongoose.model('DownloadContent', downloadContentSchema);

const sharedContentSchema = new mongoose.Schema({
  title: { type: String, default: '' },
  content: { type: String, default: '' },
  type: { type: String, default: 'PDF Document' },
  sharedWith: { type: String, default: 'Everyone' },
  target: { type: String, default: 'All' },
  targetType: { type: String, default: 'All' },
  expiryDate: { type: String, default: '' },
  downloads: { type: Number, default: 0 },
  active: { type: Boolean, default: true }
}, { timestamps: true });
export const SharedContent = mongoose.models.SharedContent || mongoose.model('SharedContent', sharedContentSchema);

const downloadVideoSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  youtubeUrl: { type: String, required: true, trim: true },
  category: { type: String, default: 'General' },
  className: { type: String, default: '' },
  description: { type: String, default: '' },
  thumbnail: { type: String, default: '' },
  duration: { type: String, default: '' },
  views: { type: Number, default: 0 }
}, { timestamps: true });
export const DownloadVideo = mongoose.models.DownloadVideo || mongoose.model('DownloadVideo', downloadVideoSchema);

// Wallet Schemas
const walletDepositSchema = new mongoose.Schema({
  date: { type: String, default: () => new Date().toISOString().split('T')[0] },
  student: { type: String, required: true },
  admNo: { type: String, default: '' },
  amount: { type: Number, required: true },
  method: { type: String, default: 'Cash' },
  receipt: { type: String, default: '' },
  submittedBy: { type: String, default: 'Admin' },
  approvedBy: { type: String, default: '' },
  approvalDate: { type: String, default: '' },
  notes: { type: String, default: '' },
  reason: { type: String, default: '' },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' }
}, { timestamps: true });
export const WalletDeposit = mongoose.models.WalletDeposit || mongoose.model('WalletDeposit', walletDepositSchema);

const walletTransactionSchema = new mongoose.Schema({
  date: { type: String, default: () => new Date().toISOString().split('T')[0] },
  student: { type: String, required: true },
  admNo: { type: String, default: '' },
  type: { type: String, default: 'Deposit' },
  method: { type: String, default: 'Cash' },
  amount: { type: Number, required: true },
  balanceAfter: { type: Number, default: 0 },
  ref: { type: String, default: '' },
  status: { type: String, default: 'Completed' }
}, { timestamps: true });
export const WalletTransaction = mongoose.models.WalletTransaction || mongoose.model('WalletTransaction', walletTransactionSchema);

const walletRefundSchema = new mongoose.Schema({
  date: { type: String, default: () => new Date().toISOString().split('T')[0] },
  student: { type: String, required: true },
  admNo: { type: String, default: '' },
  amount: { type: Number, required: true },
  reason: { type: String, default: '' },
  bankName: { type: String, default: '' },
  accountTitle: { type: String, default: '' },
  accountNo: { type: String, default: '' },
  requestedBy: { type: String, default: 'Accounts Counter' },
  status: { type: String, enum: ['Pending', 'Approved', 'Completed', 'Rejected'], default: 'Pending' }
}, { timestamps: true });
export const WalletRefund = mongoose.models.WalletRefund || mongoose.model('WalletRefund', walletRefundSchema);

// Language & Teacher Evaluation Settings Schemas
const languageSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true },
  native: { type: String, default: '' },
  alignment: { type: String, enum: ['LTL', 'RTL'], default: 'LTL' },
  active: { type: Boolean, default: true }
}, { timestamps: true });
export const Language = mongoose.models.Language || mongoose.model('Language', languageSchema);

const teacherEvaluationSettingsSchema = new mongoose.Schema({
  evaluation: { type: String, default: 'Enable' },
  evaluationApproval: { type: String, default: 'Auto' },
  submittedBy: { type: String, default: 'Student' },
  submissionTime: { type: String, default: 'Any Time' },
  ratingScale: { type: String, default: '1-10' },
  emailNotification: { type: Boolean, default: true },
  criteria: { type: Array, default: [] }
}, { timestamps: true });
export const TeacherEvaluationSettings = mongoose.models.TeacherEvaluationSettings || mongoose.model('TeacherEvaluationSettings', teacherEvaluationSettingsSchema);

// =========================================================================
// ADVANCED FEES ERP MODELS (FeeSequence, FeeStructure, StudentFeeAssignment,
// PaymentAllocation, PaymentReceipt, StudentFeeLedger, FeeCarryForwardBatch)
// =========================================================================

// Atomic Counter for sequential financial numbers (INV-YYYY-000001, REC-YYYY-000001, CF-YYYY-0001, LED-...)
const feeSequenceSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, trim: true },
  seq: { type: Number, default: 0 }
}, { timestamps: true });
export const FeeSequence = mongoose.models.FeeSequence || mongoose.model('FeeSequence', feeSequenceSchema);

// Fee Structure / Fee Plan per Program Offering & Academic Session
const feeStructureSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true, uppercase: true, unique: true },
  programId: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  programName: { type: String, required: true, trim: true },
  offeringId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProgramOffering', default: null },
  sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
  sessionName: { type: String, default: '', trim: true },
  academicYear: { type: String, default: () => String(new Date().getFullYear()) },
  semesterOrYear: { type: String, default: '' },
  feeGroupId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesGroup', default: null },
  items: [{
    feeTypeId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesType', default: null },
    head: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    billingFrequency: {
      type: String,
      enum: ['One Time', 'Monthly', 'Quarterly', 'Semester Wise', 'Annual', 'Custom'],
      default: 'Monthly'
    },
    isRecurring: { type: Boolean, default: true }
  }],
  totalAmount: { type: Number, default: 0, min: 0 },
  recurringTotal: { type: Number, default: 0, min: 0 },
  oneTimeTotal: { type: Number, default: 0, min: 0 },
  billingFrequency: {
    type: String,
    enum: ['One Time', 'Monthly', 'Quarterly', 'Semester Wise', 'Annual', 'Custom'],
    default: 'Monthly'
  },
  billingStartDate: { type: Date, default: null },
  billingEndDate: { type: Date, default: null },
  dueDayOfMonth: { type: Number, default: 10, min: 1, max: 28 },
  defaultDueDate: { type: Date, default: null },
  lateFineConfig: {
    enabled: { type: Boolean, default: false },
    type: { type: String, enum: ['Fixed', 'PerDay'], default: 'Fixed' },
    amount: { type: Number, default: 0, min: 0 },
    maxFine: { type: Number, default: 0, min: 0 },
    graceDays: { type: Number, default: 0, min: 0 }
  },
  description: { type: String, default: '' },
  isActive: { type: Boolean, default: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByName: { type: String, default: '' }
}, { timestamps: true });
feeStructureSchema.index({ programName: 1, sessionName: 1, isActive: 1 });
export const FeeStructure = mongoose.models.FeeStructure || mongoose.model('FeeStructure', feeStructureSchema);

// Student Fee Assignment connecting Student + Enrollment + FeeStructure + Custom Concessions
const studentFeeAssignmentSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
  admissionNo: { type: String, required: true, trim: true, index: true },
  studentName: { type: String, default: '' },
  enrollmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentEnrollment', default: null },
  programId: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  programName: { type: String, default: '' },
  offeringId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProgramOffering', default: null },
  sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
  sessionName: { type: String, default: '' },
  academicYear: { type: String, default: '' },
  semesterLabel: { type: String, default: '' },
  feeStructureId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeeStructure', default: null },
  feeStructureName: { type: String, default: '' },
  effectiveStartDate: { type: Date, default: Date.now },
  effectiveEndDate: { type: Date, default: null },
  billingFrequency: {
    type: String,
    enum: ['One Time', 'Monthly', 'Quarterly', 'Semester Wise', 'Annual', 'Custom'],
    default: 'Monthly'
  },
  feeItems: [{
    feeTypeId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesType', default: null },
    head: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    billingFrequency: { type: String, default: 'Monthly' },
    isRecurring: { type: Boolean, default: true }
  }],
  baseTotal: { type: Number, default: 0, min: 0 },
  concessionType: { type: String, enum: ['None', 'Fixed', 'Percentage', 'Scholarship', 'Sibling'], default: 'None' },
  concessionValue: { type: Number, default: 0, min: 0 },
  approvedDiscount: { type: Number, default: 0, min: 0 },
  specialFeeOverride: { type: Number, default: null },
  netPayablePerCycle: { type: Number, default: 0, min: 0 },
  concessionReason: { type: String, default: '' },
  periodUniqueKey: { type: String, trim: true, unique: true, sparse: true },
  status: { type: String, enum: ['Active', 'Paused', 'Completed', 'Replaced'], default: 'Active', index: true },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignedByName: { type: String, default: '' },
  history: [{
    action: String,
    previousStructureName: String,
    newStructureName: String,
    previousNetAmount: Number,
    newNetAmount: Number,
    reason: String,
    performedByName: String,
    date: { type: Date, default: Date.now }
  }]
}, { timestamps: true });
studentFeeAssignmentSchema.index({ studentId: 1, status: 1 });
export const StudentFeeAssignment = mongoose.models.StudentFeeAssignment || mongoose.model('StudentFeeAssignment', studentFeeAssignmentSchema);

// Explicit Payment Allocation linking Payments to Specific Invoices
const paymentAllocationSchema = new mongoose.Schema({
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeePayment', required: true, index: true },
  receiptNo: { type: String, required: true },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesInvoice', required: true, index: true },
  invoiceNo: { type: String, default: '' },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null, index: true },
  admissionNo: { type: String, default: '', index: true },
  billingMonth: { type: String, default: '' },
  allocatedAmount: { type: Number, required: true, min: 0 },
  creditAppliedAmount: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['Active', 'Reversed'], default: 'Active', index: true },
  allocatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  allocatedAt: { type: Date, default: Date.now }
}, { timestamps: true });
export const PaymentAllocation = mongoose.models.PaymentAllocation || mongoose.model('PaymentAllocation', paymentAllocationSchema);

// Official Confirmed Payment Receipt (never generated for unverified pending bank deposits)
const paymentReceiptSchema = new mongoose.Schema({
  receiptNo: { type: String, required: true, unique: true, trim: true },
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeePayment', required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null, index: true },
  admissionNo: { type: String, default: '', index: true },
  studentName: { type: String, required: true },
  fatherName: { type: String, default: '' },
  programName: { type: String, default: '' },
  sessionName: { type: String, default: '' },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesInvoice', default: null },
  invoiceNo: { type: String, default: '' },
  feeDetails: [{ head: String, amount: Number }],
  receivedAmount: { type: Number, required: true, min: 0 },
  paymentMethod: { type: String, default: 'Cash' },
  transactionRef: { type: String, default: '' },
  paymentDate: { type: Date, default: Date.now },
  remainingInvoiceBalance: { type: Number, default: 0 },
  receivedBy: { type: String, default: 'Cashier' },
  receivedByRole: { type: String, default: 'Accountant' },
  instituteName: { type: String, default: 'Pak Royal College' },
  status: { type: String, enum: ['Issued', 'Voided'], default: 'Issued' }
}, { timestamps: true });
export const PaymentReceipt = mongoose.models.PaymentReceipt || mongoose.model('PaymentReceipt', paymentReceiptSchema);

// Authoritative Student Financial Ledger Entry
const studentFeeLedgerSchema = new mongoose.Schema({
  entryNo: { type: String, required: true, unique: true, trim: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null, index: true },
  admissionNo: { type: String, required: true, trim: true, index: true },
  studentName: { type: String, default: '' },
  sessionName: { type: String, default: '' },
  academicYear: { type: String, default: '' },
  entryDate: { type: Date, default: Date.now, index: true },
  entryType: {
    type: String,
    enum: [
      'OPENING_BALANCE',
      'INVOICE',
      'PAYMENT',
      'DISCOUNT',
      'SCHOLARSHIP',
      'FINE',
      'CREDIT_ADVANCE',
      'CREDIT_APPLIED',
      'REFUND',
      'REVERSAL',
      'ADJUSTMENT',
      'CARRY_FORWARD_OUT',
      'CARRY_FORWARD_IN'
    ],
    required: true
  },
  debit: { type: Number, default: 0, min: 0 },
  credit: { type: Number, default: 0, min: 0 },
  runningBalance: { type: Number, default: 0 },
  description: { type: String, required: true },
  relatedInvoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesInvoice', default: null },
  relatedInvoiceNo: { type: String, default: '' },
  relatedPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeePayment', default: null },
  receiptNo: { type: String, default: '' },
  carryForwardBatchId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeeCarryForwardBatch', default: null },
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  performedByName: { type: String, default: 'System' },
  sourceKey: { type: String, trim: true, unique: true, sparse: true }
}, { timestamps: true });
studentFeeLedgerSchema.index({ admissionNo: 1, entryDate: 1, createdAt: 1 });
export const StudentFeeLedger = mongoose.models.StudentFeeLedger || mongoose.model('StudentFeeLedger', studentFeeLedgerSchema);

// Fee Carry-Forward Batch with source-to-target rollover & duplicate guard
const feeCarryForwardBatchSchema = new mongoose.Schema({
  batchNo: { type: String, required: true, unique: true, trim: true },
  sourceSessionName: { type: String, required: true },
  targetSessionName: { type: String, required: true },
  sourceYear: { type: String, default: '' },
  targetYear: { type: String, default: '' },
  filterClass: { type: String, default: '' },
  filterSection: { type: String, default: '' },
  totalStudents: { type: Number, default: 0 },
  totalAmountTransferred: { type: Number, default: 0 },
  excludedCount: { type: Number, default: 0 },
  status: { type: String, enum: ['Completed', 'Reversed'], default: 'Completed' },
  entries: [{
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    admissionNo: { type: String, required: true },
    studentName: { type: String, default: '' },
    className: { type: String, default: '' },
    section: { type: String, default: '' },
    sourceInvoiceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FeesInvoice' }],
    proposedAmount: { type: Number, default: 0 },
    transferredAmount: { type: Number, default: 0 },
    targetInvoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeesInvoice', default: null },
    targetInvoiceNo: { type: String, default: '' },
    rolloverKey: { type: String, default: '' }
  }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByName: { type: String, default: 'Super Admin' },
  notes: { type: String, default: '' }
}, { timestamps: true });
export const FeeCarryForwardBatch = mongoose.models.FeeCarryForwardBatch || mongoose.model('FeeCarryForwardBatch', feeCarryForwardBatchSchema);

// ─────────────────────────────────────────────────────────────────────────────
// AI PAPER GENERATOR & DIGITAL TEXTBOOK MODULE SCHEMAS
// ─────────────────────────────────────────────────────────────────────────────

const digitalTextbookSchema = new mongoose.Schema({
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true, index: true },
  title: { type: String, required: true, trim: true },
  subject: { type: String, required: true, trim: true, index: true },
  className: { type: String, default: '', trim: true, index: true },
  category: { type: String, default: '' },
  author: { type: String, default: '' },
  publisher: { type: String, default: '' },
  bookNo: { type: String, default: '' },
  isbnNo: { type: String, default: '' },
  academicSession: { type: String, default: '' },
  edition: { type: String, default: '' },
  language: { type: String, enum: ['English', 'Urdu', 'Bilingual'], default: 'English' },
  fileName: { type: String, required: true },
  fileSizeBytes: { type: Number, required: true, min: 1 },
  mimeType: { type: String, default: 'application/pdf' },
  fileSha256: { type: String, required: true, index: true },
  storageProvider: { type: String, enum: ['cloudflare-r2', 'mongodb-gridfs'], required: true },
  storageKey: { type: String, required: true },
  storageBucket: { type: String, default: '' },
  gridFsFileId: { type: String, default: '' },
  processingStatus: {
    type: String,
    enum: ['Uploaded', 'Processing', 'Completed', 'Failed'],
    default: 'Uploaded',
    index: true
  },
  processingError: { type: String, default: '' },
  ocrRequired: { type: Boolean, default: false },
  ocrStatus: {
    type: String,
    enum: ['NotNeeded', 'Pending', 'Processing', 'Completed', 'Failed'],
    default: 'NotNeeded'
  },
  extractionMethod: {
    type: String,
    enum: ['pdf-text-layer', 'gemini-ocr', 'manual'],
    default: 'pdf-text-layer'
  },
  totalPages: { type: Number, default: 0 },
  totalCharacters: { type: Number, default: 0 },
  chaptersCount: { type: Number, default: 0 },
  processedAt: { type: Date, default: null },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  uploadedByName: { type: String, default: '' },
  uploadedByRole: { type: String, default: '' }
}, { timestamps: true });

digitalTextbookSchema.index({ subject: 1, className: 1, processingStatus: 1 });
export const DigitalTextbook = mongoose.models.DigitalTextbook || mongoose.model('DigitalTextbook', digitalTextbookSchema);

const textbookChunkSubSchema = new mongoose.Schema({
  chunkIndex: { type: Number, required: true },
  startPage: { type: Number, required: true, min: 1 },
  endPage: { type: Number, required: true, min: 1 },
  text: { type: String, required: true },
  charCount: { type: Number, default: 0 }
}, { _id: false });

const textbookChapterSchema = new mongoose.Schema({
  textbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'DigitalTextbook', required: true, index: true },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', default: null },
  chapterNumber: { type: Number, required: true, min: 1 },
  chapterLabel: { type: String, default: '' },
  title: { type: String, required: true, trim: true },
  startPage: { type: Number, required: true, min: 1 },
  endPage: { type: Number, required: true, min: 1 },
  summary: { type: String, default: '' },
  keyTopics: [{ type: String }],
  characterCount: { type: Number, default: 0 },
  wordCount: { type: Number, default: 0 },
  isManuallyEdited: { type: Boolean, default: false },
  chunks: [textbookChunkSubSchema],
  fullText: { type: String, default: '' }
}, { timestamps: true });

textbookChapterSchema.index({ textbookId: 1, chapterNumber: 1 });
textbookChapterSchema.index({ title: 'text', fullText: 'text', keyTopics: 'text' });
export const TextbookChapter = mongoose.models.TextbookChapter || mongoose.model('TextbookChapter', textbookChapterSchema);

const aiPaperOptionSubSchema = new mongoose.Schema({
  label: { type: String, required: true },
  text: { type: String, required: true }
}, { _id: false });

const aiPaperQuestionSubSchema = new mongoose.Schema({
  questionId: { type: String, required: true },
  questionNumber: { type: Number, required: true },
  questionType: { type: String, required: true },
  prompt: { type: String, required: true },
  marks: { type: Number, required: true, min: 0.5 },
  difficulty: { type: String, default: 'Medium' },
  options: [aiPaperOptionSubSchema],
  answerLines: { type: Number, default: 0 },
  sourceChapterNumber: { type: Number, default: null },
  sourceChapterTitle: { type: String, default: '' },
  sourcePage: { type: Number, default: null }
}, { _id: false });

const aiPaperSectionSubSchema = new mongoose.Schema({
  sectionId: { type: String, required: true },
  title: { type: String, required: true },
  instruction: { type: String, default: '' },
  questionType: { type: String, required: true },
  marksPerQuestion: { type: Number, default: 1 },
  totalSectionMarks: { type: Number, default: 0 },
  order: { type: Number, default: 0 },
  questions: [aiPaperQuestionSubSchema]
}, { _id: false });

const aiPaperSchema = new mongoose.Schema({
  paperTitle: { type: String, required: true, trim: true },
  academicSession: { type: String, default: '' },
  className: { type: String, required: true, trim: true, index: true },
  section: { type: String, default: '' },
  subject: { type: String, required: true, trim: true, index: true },
  examType: { type: String, default: 'Mid-Term Examination' },
  examDate: { type: String, default: '' },
  duration: { type: String, default: '90 Minutes' },
  totalMarks: { type: Number, required: true, min: 1 },
  difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard', 'Mixed'], default: 'Medium' },
  language: { type: String, enum: ['English', 'Urdu'], default: 'English' },
  customInstructions: { type: String, default: '' },
  generalInstructions: [{ type: String }],
  textbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'DigitalTextbook', required: true, index: true },
  textbookTitle: { type: String, default: '' },
  selectedChapters: [{
    chapterId: { type: mongoose.Schema.Types.ObjectId, ref: 'TextbookChapter' },
    chapterNumber: { type: Number },
    title: { type: String, default: '' },
    startPage: { type: Number },
    endPage: { type: Number }
  }],
  distribution: [{
    questionType: { type: String, required: true },
    label: { type: String, default: '' },
    count: { type: Number, required: true, min: 1 },
    marksPerQuestion: { type: Number, required: true, min: 0.5 },
    sectionTitle: { type: String, default: '' },
    customPrompt: { type: String, default: '' }
  }],
  sections: [aiPaperSectionSubSchema],
  status: {
    type: String,
    enum: ['Draft', 'Approved', 'Finalized', 'Archived'],
    default: 'Draft',
    index: true
  },
  approvedAt: { type: Date, default: null },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  finalizedAt: { type: Date, default: null },
  aiProvider: { type: String, default: 'gemini' },
  aiModel: { type: String, default: '' },
  warnings: [{ type: String }],
  duplicatedFrom: { type: mongoose.Schema.Types.ObjectId, ref: 'AIPaper', default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  createdByName: { type: String, default: '' },
  createdByRole: { type: String, default: '' }
}, { timestamps: true });

aiPaperSchema.index({ createdBy: 1, createdAt: -1 });
aiPaperSchema.index({ className: 1, subject: 1, status: 1 });
export const AIPaper = mongoose.models.AIPaper || mongoose.model('AIPaper', aiPaperSchema);

const aiPaperAnswerKeyEntrySubSchema = new mongoose.Schema({
  questionId: { type: String, required: true },
  sectionId: { type: String, default: '' },
  sectionTitle: { type: String, default: '' },
  questionNumber: { type: Number, required: true },
  questionType: { type: String, required: true },
  marks: { type: Number, required: true },
  correctOption: { type: String, default: '' },
  answerText: { type: String, default: '' },
  markingGuidance: { type: String, default: '' },
  sourceChapterTitle: { type: String, default: '' },
  sourcePage: { type: Number, default: null }
}, { _id: false });

const aiPaperAnswerKeySchema = new mongoose.Schema({
  paperId: { type: mongoose.Schema.Types.ObjectId, ref: 'AIPaper', required: true, unique: true, index: true },
  paperTitle: { type: String, default: '' },
  subject: { type: String, default: '' },
  className: { type: String, default: '' },
  totalMarks: { type: Number, default: 0 },
  entries: [aiPaperAnswerKeyEntrySubSchema],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

export const AIPaperAnswerKey = mongoose.models.AIPaperAnswerKey || mongoose.model('AIPaperAnswerKey', aiPaperAnswerKeySchema);

const aiPaperHistorySchema = new mongoose.Schema({
  paperId: { type: mongoose.Schema.Types.ObjectId, ref: 'AIPaper', default: null, index: true },
  textbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'DigitalTextbook', default: null },
  action: {
    type: String,
    enum: [
      'GENERATED',
      'REGENERATED_PAPER',
      'REGENERATED_SECTION',
      'REGENERATED_QUESTION',
      'EDITED',
      'APPROVED',
      'FINALIZED',
      'DUPLICATED',
      'EXPORTED_PAPER_PDF',
      'EXPORTED_ANSWER_KEY_PDF',
      'GENERATION_FAILED'
    ],
    required: true,
    index: true
  },
  paperTitle: { type: String, default: '' },
  subject: { type: String, default: '' },
  className: { type: String, default: '' },
  academicSession: { type: String, default: '' },
  selectedChapterTitles: [{ type: String }],
  totalMarks: { type: Number, default: 0 },
  difficulty: { type: String, default: '' },
  language: { type: String, default: 'English' },
  aiProvider: { type: String, default: 'gemini' },
  aiModel: { type: String, default: '' },
  questionsGenerated: { type: Number, default: 0 },
  durationMs: { type: Number, default: 0 },
  configSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
  notes: { type: String, default: '' },
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  performedByName: { type: String, default: '' },
  performedByRole: { type: String, default: '' }
}, { timestamps: true });

aiPaperHistorySchema.index({ performedBy: 1, createdAt: -1 });
export const AIPaperHistory = mongoose.models.AIPaperHistory || mongoose.model('AIPaperHistory', aiPaperHistorySchema);

const aiPaperGeneratorSettingsSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  defaultModel: { type: String, default: 'gemini-3.5-flash-lite' },
  defaultDuration: { type: String, default: '90 Minutes' },
  defaultDifficulty: { type: String, enum: ['Easy', 'Medium', 'Hard', 'Mixed'], default: 'Medium' },
  defaultLanguage: { type: String, enum: ['English', 'Urdu'], default: 'English' },
  defaultInstructions: [{ type: String }],
  enforceTeacherSubjectAssignment: { type: Boolean, default: true },
  allowTeacherTextbookUpload: { type: Boolean, default: true },
  allowTeacherDeleteOwnPapers: { type: Boolean, default: true },
  maxPdfSizeMb: { type: Number, default: 25, min: 1, max: 100 },
  maxChapterCharsForAi: { type: Number, default: 48000, min: 4000, max: 150000 },
  headerSubtitle: { type: String, default: 'Department of Examinations & Academic Assessment' },
  showAnswerLinesInPdf: { type: Boolean, default: true },
  showSourceCitationsInEditor: { type: Boolean, default: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

export const AIPaperGeneratorSettings =
  mongoose.models.AIPaperGeneratorSettings ||
  mongoose.model('AIPaperGeneratorSettings', aiPaperGeneratorSettingsSchema);
