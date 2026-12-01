import { StudentEnrollment, ProgramOffering, AcademicSession, Student } from '@/lib/models';

const normalizeStr = (val) => {
  if (!val) return '';
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? '' : val.toISOString().slice(0, 10);
  }
  return String(val).trim();
};

/**
 * Resolves live sessionStartDate, sessionEndDate, and sessionName for a list of student records
 * by consulting StudentEnrollment -> ProgramOffering -> AcademicSession in MongoDB.
 */
export async function enrichStudentsWithLiveSession(students) {
  if (!Array.isArray(students) || students.length === 0) return students || [];

  try {
    const studentIds = students.map(s => s?._id).filter(Boolean);
    const [enrollments, offerings, sessions] = await Promise.all([
      studentIds.length > 0
        ? StudentEnrollment.find({ studentId: { $in: studentIds } })
            .sort({ createdAt: -1 })
            .select('studentId offeringId sessionId sessionName sessionStartDate sessionEndDate admissionYear')
            .lean()
        : Promise.resolve([]),
      ProgramOffering.find()
        .select('_id programName sessionId sessionName sessionYear sessionStartDate sessionEndDate')
        .lean(),
      AcademicSession.find()
        .select('_id name year startDate endDate isCurrent')
        .lean()
    ]);

    const offeringById = new Map(offerings.map(o => [String(o._id), o]));
    const sessionById = new Map(sessions.map(s => [String(s._id), s]));
    const sessionByYear = new Map();
    for (const s of sessions) {
      if (s.year && (!sessionByYear.has(s.year) || s.isCurrent)) {
        sessionByYear.set(s.year, s);
      }
    }

    const latestEnrollmentByStudent = new Map();
    for (const enr of enrollments) {
      const sid = String(enr.studentId);
      if (!latestEnrollmentByStudent.has(sid)) {
        latestEnrollmentByStudent.set(sid, enr);
      }
    }

    const offeringsByProgramName = new Map();
    for (const off of offerings) {
      const key = normalizeStr(off.programName).toLowerCase();
      if (!key) continue;
      if (!offeringsByProgramName.has(key)) offeringsByProgramName.set(key, []);
      offeringsByProgramName.get(key).push(off);
    }

    return students.map(st => {
      if (!st) return st;

      const enr = latestEnrollmentByStudent.get(String(st._id));
      let liveSessionName = normalizeStr(st.sessionName);
      let liveStart = normalizeStr(st.sessionStartDate);
      let liveEnd = normalizeStr(st.sessionEndDate);

      if (enr) {
        const off = enr.offeringId ? offeringById.get(String(enr.offeringId)) : null;
        const sess = (off?.sessionId && sessionById.get(String(off.sessionId))) ||
                     (enr.sessionId && sessionById.get(String(enr.sessionId))) ||
                     null;

        liveSessionName = normalizeStr(off?.sessionName) || normalizeStr(enr.sessionName) || normalizeStr(sess?.name) || liveSessionName;
        liveStart = normalizeStr(off?.sessionStartDate) || normalizeStr(enr.sessionStartDate) || normalizeStr(sess?.startDate) || liveStart;
        liveEnd = normalizeStr(off?.sessionEndDate) || normalizeStr(enr.sessionEndDate) || normalizeStr(sess?.endDate) || liveEnd;
      } else {
        const progKey = normalizeStr(st.className).toLowerCase();
        const progOfferings = offeringsByProgramName.get(progKey) || [];
        const yearMatch = String(st.academicYear || '').match(/\d{4}/);
        const targetYear = yearMatch ? parseInt(yearMatch[0], 10) : null;

        const matchedOff =
          (targetYear ? progOfferings.find(o => Number(o.sessionYear) === targetYear) : null) ||
          progOfferings[0] ||
          null;

        const matchedSess =
          (matchedOff?.sessionId ? sessionById.get(String(matchedOff.sessionId)) : null) ||
          (targetYear ? sessionByYear.get(targetYear) : null) ||
          null;

        if (!liveSessionName) {
          liveSessionName = normalizeStr(matchedOff?.sessionName) || normalizeStr(matchedSess?.name);
        }
        if (!liveStart) {
          liveStart = normalizeStr(matchedOff?.sessionStartDate) || normalizeStr(matchedSess?.startDate);
        }
        if (!liveEnd) {
          liveEnd = normalizeStr(matchedOff?.sessionEndDate) || normalizeStr(matchedSess?.endDate);
        }
      }

      return {
        ...st,
        sessionName: liveSessionName || st.sessionName || '',
        sessionStartDate: liveStart || '',
        sessionEndDate: liveEnd || ''
      };
    });
  } catch (err) {
    console.warn('enrichStudentsWithLiveSession warning:', err.message);
    return students;
  }
}

/**
 * Propagates updated ProgramOffering session fields to linked enrollments and students.
 */
export async function syncOfferingSessionToStudents(offering) {
  if (!offering?._id) return;

  const sessionStartDate = normalizeStr(offering.sessionStartDate);
  const sessionEndDate = normalizeStr(offering.sessionEndDate);
  const sessionName = normalizeStr(offering.sessionName);

  const enrollments = await StudentEnrollment.find({ offeringId: offering._id }).select('studentId').lean();
  const studentIds = enrollments.map(e => e.studentId).filter(Boolean);

  await StudentEnrollment.updateMany(
    { offeringId: offering._id },
    {
      $set: {
        sessionId: offering.sessionId,
        sessionName,
        sessionStartDate,
        sessionEndDate
      }
    }
  );

  if (studentIds.length > 0) {
    const startYearMatch = sessionStartDate.match(/^(\d{4})/);
    const endYearMatch = sessionEndDate.match(/^(\d{4})/);
    const academicYearUpdate =
      startYearMatch && endYearMatch
        ? `${startYearMatch[1]}-${endYearMatch[1]}`
        : undefined;

    await Student.updateMany(
      { _id: { $in: studentIds } },
      {
        $set: {
          sessionName,
          sessionStartDate,
          sessionEndDate,
          ...(academicYearUpdate ? { academicYear: academicYearUpdate } : {})
        }
      }
    );
  }
}
