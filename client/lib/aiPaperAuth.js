import { NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/authGuard';
import {
  Teacher,
  AssignSubject,
  ClassTeacher,
  AIPaperGeneratorSettings
} from '@/lib/models';

export const AI_PAPER_ALLOWED_ROLES = ['Super Admin', 'Admin', 'Teacher'];
export const AI_PAPER_ADMIN_ROLES = ['Super Admin', 'Admin'];

const escapeRegex = (val = '') => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function isAiPaperRoleAllowed(role) {
  return AI_PAPER_ALLOWED_ROLES.includes(String(role || '').trim());
}

/**
 * Strictly authenticates and authorizes requests for the AI Paper Generator module.
 * Denies Student, Librarian, Accountant, Parent, Cashier, Finance Manager, Staff, etc. with HTTP 403.
 */
export async function authorizeAiPaperRequest(req, options = {}) {
  const allowedRoles = options.adminOnly ? AI_PAPER_ADMIN_ROLES : AI_PAPER_ALLOWED_ROLES;
  const { user, error } = await authenticateRequest(req, {
    allowedRoles,
    requireCanDelete: Boolean(options.requireCanDelete)
  });

  if (error) {
    return { user: null, error };
  }

  if (!user || !allowedRoles.includes(user.role)) {
    return {
      user: null,
      error: NextResponse.json(
        {
          success: false,
          message: `Access denied. Role '${user?.role || 'Unknown'}' is not permitted to access AI Paper Generator.`
        },
        { status: 403 }
      )
    };
  }

  return { user, error: null };
}

export async function getModuleSettings() {
  let doc = await AIPaperGeneratorSettings.findOne({ key: 'default' }).lean();
  if (!doc) {
    const created = await AIPaperGeneratorSettings.create({
      key: 'default',
      defaultModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      defaultDuration: '90 Minutes',
      defaultDifficulty: 'Medium',
      defaultLanguage: 'English',
      defaultInstructions: [
        'Attempt all sections according to the instructions given at the start of each section.',
        'Write neat, legible answers and show complete steps for numerical or analytical questions.',
        'Overwriting or cutting in Multiple Choice Questions (MCQs) is not allowed.'
      ],
      enforceTeacherSubjectAssignment: true,
      allowTeacherTextbookUpload: true,
      allowTeacherDeleteOwnPapers: true,
      maxPdfSizeMb: Number(process.env.AI_PAPER_MAX_PDF_MB || 25) || 25,
      maxChapterCharsForAi: 48000,
      headerSubtitle: 'Department of Examinations & Academic Assessment',
      showAnswerLinesInPdf: true,
      showSourceCitationsInEditor: true
    });
    doc = created.toObject();
  }
  return doc;
}

/**
 * Resolves a Teacher's assigned classes and subjects across Teacher, AssignSubject, and ClassTeacher records.
 */
export async function getTeacherAcademicScope(user) {
  if (!user || user.role !== 'Teacher') {
    return {
      isRestricted: false,
      hasExplicitAssignments: false,
      classes: [],
      subjects: []
    };
  }

  const classesSet = new Set();
  const subjectsSet = new Set();

  const fullName = String(
    user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username || ''
  ).trim();
  const email = String(user.email || '').trim().toLowerCase();

  const teacherOr = [{ user: user._id }];
  if (user.referenceId) teacherOr.push({ _id: user.referenceId });
  if (email) teacherOr.push({ email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' } });

  const teacherDoc = await Teacher.findOne({ $or: teacherOr }).lean().catch(() => null);
  if (teacherDoc) {
    if (teacherDoc.assignedClass) classesSet.add(String(teacherDoc.assignedClass).trim());
    if (Array.isArray(teacherDoc.subjects)) {
      teacherDoc.subjects.forEach((s) => {
        if (s && String(s).trim()) subjectsSet.add(String(s).trim());
      });
    }
  }

  const teacherNameCandidates = new Set();
  if (fullName) teacherNameCandidates.add(fullName);
  if (teacherDoc) {
    const tName = `${teacherDoc.firstName || ''} ${teacherDoc.lastName || ''}`.trim();
    if (tName) teacherNameCandidates.add(tName);
  }

  if (teacherNameCandidates.size > 0) {
    const nameOr = Array.from(teacherNameCandidates).map((n) => ({
      teacher: { $regex: `^${escapeRegex(n)}$`, $options: 'i' }
    }));

    const [assignedSubjs, classTeachers] = await Promise.all([
      AssignSubject.find({ $or: nameOr }).lean().catch(() => []),
      ClassTeacher.find({ $or: nameOr }).lean().catch(() => [])
    ]);

    for (const asg of assignedSubjs) {
      if (asg.className) classesSet.add(String(asg.className).trim());
      if (asg.subject) subjectsSet.add(String(asg.subject).trim());
    }
    for (const ct of classTeachers) {
      if (ct.className) classesSet.add(String(ct.className).trim());
    }
  }

  const classes = Array.from(classesSet).filter(Boolean);
  const subjects = Array.from(subjectsSet).filter(Boolean);
  const hasExplicitAssignments = classes.length > 0 || subjects.length > 0;

  return {
    isRestricted: hasExplicitAssignments,
    hasExplicitAssignments,
    classes,
    subjects
  };
}

export function isSubjectOrClassAllowedForTeacher(scope, { className = '', subject = '' }, enforce = true) {
  if (!enforce || !scope || !scope.isRestricted) return true;

  const norm = (s) => String(s || '').trim().toLowerCase();
  const targetClass = norm(className);
  const targetSubject = norm(subject);

  if (targetClass && scope.classes.length > 0) {
    const classMatch = scope.classes.some(
      (c) => norm(c) === targetClass || targetClass.includes(norm(c)) || norm(c).includes(targetClass)
    );
    if (!classMatch) return false;
  }

  if (targetSubject && scope.subjects.length > 0) {
    const subjMatch = scope.subjects.some(
      (s) => norm(s) === targetSubject || targetSubject.includes(norm(s)) || norm(s).includes(targetSubject)
    );
    if (!subjMatch) return false;
  }

  return true;
}

export function canAccessPaperRecord(user, paper) {
  if (!user || !paper) return false;
  if (user.role === 'Super Admin' || user.role === 'Admin') return true;
  if (user.role === 'Teacher') {
    return String(paper.createdBy) === String(user._id);
  }
  return false;
}

export function canModifyTextbookRecord(user, textbook) {
  if (!user || !textbook) return false;
  if (user.role === 'Super Admin' || user.role === 'Admin') return true;
  if (user.role === 'Teacher') {
    return String(textbook.uploadedBy) === String(user._id);
  }
  return false;
}
