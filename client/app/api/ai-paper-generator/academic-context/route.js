import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  AcademicSession,
  Class,
  Program,
  ProgramOffering,
  Section,
  Subject,
  ExamType,
  Book,
  BookCategory,
  Setting,
  DigitalTextbook,
  TextbookChapter,
  AIPaper,
  AIPaperHistory
} from '@/lib/models';
import {
  authorizeAiPaperRequest,
  getModuleSettings,
  getTeacherAcademicScope
} from '@/lib/aiPaperAuth';
import { getStorageStatusSummary } from '@/lib/storageAdapter';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();

    const [
      moduleSettings,
      teacherScope,
      schoolSetting,
      sessionsRaw,
      classesRaw,
      programsRaw,
      offeringsRaw,
      sectionsRaw,
      subjectsRaw,
      examTypesRaw,
      booksRaw,
      bookCategoriesRaw
    ] = await Promise.all([
      getModuleSettings(),
      getTeacherAcademicScope(user),
      Setting.findOne({}).lean().catch(() => null),
      AcademicSession.find({}).sort({ isCurrent: -1, year: -1 }).lean().catch(() => []),
      Class.find({}).sort({ name: 1 }).lean().catch(() => []),
      Program.find({ isActive: { $ne: false } }).sort({ name: 1 }).lean().catch(() => []),
      ProgramOffering.find({ isActive: { $ne: false } }).select('programName sessionName').lean().catch(() => []),
      Section.find({}).sort({ name: 1 }).lean().catch(() => []),
      Subject.find({}).sort({ name: 1 }).lean().catch(() => []),
      ExamType.find({}).sort({ name: 1 }).lean().catch(() => []),
      Book.find({}).sort({ createdAt: -1 }).lean().catch(() => []),
      BookCategory.find({}).sort({ name: 1 }).lean().catch(() => [])
    ]);

    // Build deduplicated live Academic Sessions from database
    const sessionSet = new Set();
    for (const s of sessionsRaw) {
      if (s?.name) sessionSet.add(String(s.name).trim());
    }
    for (const off of offeringsRaw) {
      if (off?.sessionName) sessionSet.add(String(off.sessionName).trim());
    }
    if (schoolSetting?.session) sessionSet.add(String(schoolSetting.session).trim());
    if (schoolSetting?.academicYear) sessionSet.add(String(schoolSetting.academicYear).trim());
    if (sessionSet.size === 0) {
      const yr = new Date().getFullYear();
      sessionSet.add(`${yr}-${yr + 1}`);
    }

    // Build deduplicated live Classes & Programs from database
    const classMap = new Map();
    for (const c of classesRaw) {
      const name = String(c?.name || '').trim();
      if (name && !classMap.has(name.toLowerCase())) {
        classMap.set(name.toLowerCase(), {
          name,
          type: 'Class',
          sections: Array.isArray(c.sections) ? c.sections.filter(Boolean) : []
        });
      }
    }
    for (const p of programsRaw) {
      const name = String(p?.name || '').trim();
      if (name && !classMap.has(name.toLowerCase())) {
        classMap.set(name.toLowerCase(), {
          name,
          code: p.code || '',
          type: 'Program',
          sections: []
        });
      }
    }
    for (const off of offeringsRaw) {
      const name = String(off?.programName || '').trim();
      if (name && !classMap.has(name.toLowerCase())) {
        classMap.set(name.toLowerCase(), { name, type: 'Program', sections: [] });
      }
    }

    let classes = Array.from(classMap.values());

    // Build deduplicated live Subjects from Subject & Book collections
    const subjectMap = new Map();
    for (const s of subjectsRaw) {
      const name = String(s?.name || '').trim();
      if (name && !subjectMap.has(name.toLowerCase())) {
        subjectMap.set(name.toLowerCase(), {
          _id: String(s._id),
          name,
          code: s.code || '',
          className: s.className || '',
          type: s.type || 'Theory'
        });
      }
    }
    for (const b of booksRaw) {
      const name = String(b?.subject || '').trim();
      if (name && !subjectMap.has(name.toLowerCase())) {
        subjectMap.set(name.toLowerCase(), {
          _id: `book-subj-${name.toLowerCase()}`,
          name,
          code: '',
          className: b.className || '',
          type: 'Theory'
        });
      }
    }

    let subjects = Array.from(subjectMap.values());

    // Enforce teacher subject/class restrictions where configured and present
    if (
      user.role === 'Teacher' &&
      moduleSettings.enforceTeacherSubjectAssignment &&
      teacherScope.isRestricted
    ) {
      if (teacherScope.classes.length > 0) {
        const allowedLower = teacherScope.classes.map((c) => c.toLowerCase());
        const filteredClasses = classes.filter((c) =>
          allowedLower.some(
            (ac) =>
              c.name.toLowerCase() === ac ||
              c.name.toLowerCase().includes(ac) ||
              ac.includes(c.name.toLowerCase())
          )
        );
        if (filteredClasses.length > 0) {
          classes = filteredClasses;
        } else {
          classes = teacherScope.classes.map((name) => ({ name, type: 'Class', sections: [] }));
        }
      }

      if (teacherScope.subjects.length > 0) {
        const allowedSubjLower = teacherScope.subjects.map((s) => s.toLowerCase());
        const filteredSubjects = subjects.filter((s) =>
          allowedSubjLower.some(
            (as) =>
              s.name.toLowerCase() === as ||
              s.name.toLowerCase().includes(as) ||
              as.includes(s.name.toLowerCase())
          )
        );
        if (filteredSubjects.length > 0) {
          subjects = filteredSubjects;
        } else {
          subjects = teacherScope.subjects.map((name, i) => ({
            _id: `assigned-${i}`,
            name,
            code: '',
            className: '',
            type: 'Theory'
          }));
        }
      }
    }

    const sections = sectionsRaw.map((s) => String(s?.name || '').trim()).filter(Boolean);
    const examTypes = examTypesRaw.map((e) => String(e?.name || '').trim()).filter(Boolean);

    // Overview metrics scoped by role
    const paperQuery = user.role === 'Teacher' ? { createdBy: user._id } : {};
    const historyQuery = user.role === 'Teacher' ? { performedBy: user._id } : {};

    const [
      totalTextbooks,
      readyTextbooks,
      failedTextbooks,
      totalChapters,
      totalPapers,
      draftPapers,
      approvedPapers,
      finalizedPapers,
      recentPapers,
      recentHistory
    ] = await Promise.all([
      DigitalTextbook.countDocuments({}),
      DigitalTextbook.countDocuments({ processingStatus: 'Completed' }),
      DigitalTextbook.countDocuments({ processingStatus: 'Failed' }),
      TextbookChapter.countDocuments({}),
      AIPaper.countDocuments(paperQuery),
      AIPaper.countDocuments({ ...paperQuery, status: 'Draft' }),
      AIPaper.countDocuments({ ...paperQuery, status: 'Approved' }),
      AIPaper.countDocuments({ ...paperQuery, status: 'Finalized' }),
      AIPaper.find(paperQuery)
        .select('paperTitle subject className totalMarks difficulty language status aiModel createdByName createdAt updatedAt')
        .sort({ updatedAt: -1 })
        .limit(6)
        .lean(),
      AIPaperHistory.find(historyQuery)
        .sort({ createdAt: -1 })
        .limit(8)
        .lean()
    ]);

    const geminiConfigured = Boolean(String(process.env.GEMINI_API_KEY || '').trim());
    const activeGeminiModel =
      String(process.env.GEMINI_MODEL || moduleSettings.defaultModel || 'gemini-3.5-flash-lite').trim();

    return NextResponse.json({
      success: true,
      data: {
        institution: {
          schoolName: schoolSetting?.schoolName || 'Pak Royal College Sharaqpur',
          schoolCode: schoolSetting?.schoolCode || 'PRC-001',
          address:
            schoolSetting?.address ||
            'Lal Puli Stop Main Jaranwala Road Sharaqpur Sharif District Sheikhupura',
          phone: schoolSetting?.phone || '03 111 444 810',
          email: schoolSetting?.email || 'info@pakroyalcollege.edu.pk',
          schoolLogo: schoolSetting?.schoolLogo || '/pak-royal-college-logo.png'
        },
        sessions: Array.from(sessionSet),
        classes,
        sections,
        subjects,
        examTypes,
        libraryBooks: booksRaw,
        bookCategories: bookCategoriesRaw,
        teacherScope,
        moduleSettings,
        aiStatus: {
          provider: 'Google Gemini',
          configured: geminiConfigured,
          model: activeGeminiModel
        },
        storageStatus: getStorageStatusSummary(),
        metrics: {
          totalTextbooks,
          readyTextbooks,
          failedTextbooks,
          totalChapters,
          totalPapers,
          draftPapers,
          approvedPapers,
          finalizedPapers
        },
        recentPapers,
        recentHistory
      }
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/academic-context error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to load academic context.' },
      { status: 500 }
    );
  }
}
