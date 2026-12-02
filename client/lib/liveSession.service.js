import { StudentEnrollment, ProgramOffering, AcademicSession, Program, Student } from '@/lib/models';
import { normalizeProgramDuration } from '@/lib/academicUtils';

const normalizeStr = (val) => {
  if (!val) return '';
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? '' : val.toISOString().slice(0, 10);
  }
  return String(val).trim();
};

/**
 * Resolves live sessionStartDate, sessionEndDate, sessionName, and programDuration
 * for a list of student records by consulting StudentEnrollment -> ProgramOffering -> AcademicSession / Program.
 */
export async function enrichStudentsWithLiveSession(students) {
  if (!Array.isArray(students) || students.length === 0) return students || [];

  try {
    const studentIds = students.map(s => s?._id).filter(Boolean);
    const [enrollments, offerings, sessions, programs] = await Promise.all([
      studentIds.length > 0
        ? StudentEnrollment.find({ studentId: { $in: studentIds } })
            .sort({ createdAt: -1 })
            .select('studentId offeringId sessionId sessionName sessionStartDate sessionEndDate duration admissionYear')
            .lean()
        : Promise.resolve([]),
      ProgramOffering.find()
        .select('_id programName duration sessionId sessionName sessionYear sessionStartDate sessionEndDate')
        .lean(),
      AcademicSession.find()
        .select('_id name year startDate endDate isCurrent')
        .lean(),
      Program.find()
        .select('_id name code defaultDuration')
        .lean()
        .catch(() => [])
    ]);

    const offeringById = new Map(offerings.map(o => [String(o._id), o]));
    const sessionById = new Map(sessions.map(s => [String(s._id), s]));
    const sessionByYear = new Map();
    for (const s of sessions) {
      if (s.year && (!sessionByYear.has(s.year) || s.isCurrent)) {
        sessionByYear.set(s.year, s);
      }
    }
    const programByKey = new Map();
    for (const p of (programs || [])) {
      if (p?.name) programByKey.set(normalizeStr(p.name).toLowerCase(), p);
      if (p?.code) {
        const codeLow = normalizeStr(p.code).toLowerCase();
        programByKey.set(codeLow, p);
        programByKey.set(codeLow.replace(/[-_]/g, ' '), p);
      }
    }

    const findOfferingsForClass = (rawClass) => {
      const cleaned = normalizeStr(rawClass).toLowerCase().replace(/\s+\b(i|ii|iii|iv|part\s*[12])\b$/i, '').trim();
      if (!cleaned) return { list: [], prog: null };
      if (offeringsByProgramName.has(cleaned)) {
        return { list: offeringsByProgramName.get(cleaned), prog: programByKey.get(cleaned) || null };
      }
      const matchedProg = programByKey.get(cleaned) || programByKey.get(cleaned.replace(/\s+/g, '-')) || null;
      if (matchedProg?.name) {
        const byProgName = offeringsByProgramName.get(normalizeStr(matchedProg.name).toLowerCase());
        if (byProgName) return { list: byProgName, prog: matchedProg };
      }
      if (cleaned.length >= 3) {
        for (const [k, list] of offeringsByProgramName.entries()) {
          if (k.startsWith(cleaned) || k.includes(cleaned)) {
            return { list, prog: programByKey.get(k) || matchedProg };
          }
        }
        for (const [k, prog] of programByKey.entries()) {
          if (k.startsWith(cleaned) || k.includes(cleaned)) {
            const list = offeringsByProgramName.get(normalizeStr(prog.name).toLowerCase()) || [];
            return { list, prog };
          }
        }
      }
      return { list: [], prog: matchedProg };
    };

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
      let liveDuration = normalizeProgramDuration(st.programDuration || st.duration || '');

      if (enr) {
        const off = enr.offeringId ? offeringById.get(String(enr.offeringId)) : null;
        const sess = (off?.sessionId && sessionById.get(String(off.sessionId))) ||
                     (enr.sessionId && sessionById.get(String(enr.sessionId))) ||
                     null;

        liveSessionName = normalizeStr(off?.sessionName) || normalizeStr(enr.sessionName) || normalizeStr(sess?.name) || liveSessionName;
        liveStart = normalizeStr(off?.sessionStartDate) || normalizeStr(enr.sessionStartDate) || normalizeStr(sess?.startDate) || liveStart;
        liveEnd = normalizeStr(off?.sessionEndDate) || normalizeStr(enr.sessionEndDate) || normalizeStr(sess?.endDate) || liveEnd;
        liveDuration =
          normalizeProgramDuration(off?.duration) ||
          normalizeProgramDuration(enr.duration) ||
          liveDuration;
      } else {
        const { list: progOfferings, prog: matchedProg } = findOfferingsForClass(st.className);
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
        if (!liveDuration) {
          liveDuration =
            normalizeProgramDuration(matchedOff?.duration) ||
            normalizeProgramDuration(matchedProg?.defaultDuration);
        }
      }

      return {
        ...st,
        sessionName: liveSessionName || st.sessionName || '',
        sessionStartDate: liveStart || '',
        sessionEndDate: liveEnd || '',
        programDuration: liveDuration || '',
        duration: liveDuration || ''
      };
    });
  } catch (err) {
    console.warn('enrichStudentsWithLiveSession warning:', err.message);
    return students;
  }
}

/**
 * Propagates updated ProgramOffering session dates and program duration to linked enrollments and students.
 */
export async function syncOfferingSessionToStudents(offering) {
  if (!offering?._id) return;

  const sessionStartDate = normalizeStr(offering.sessionStartDate);
  const sessionEndDate = normalizeStr(offering.sessionEndDate);
  const sessionName = normalizeStr(offering.sessionName);
  const duration = normalizeProgramDuration(offering.duration || '');

  const enrollments = await StudentEnrollment.find({ offeringId: offering._id }).select('studentId').lean();
  const studentIds = enrollments.map(e => e.studentId).filter(Boolean);

  await StudentEnrollment.updateMany(
    { offeringId: offering._id },
    {
      $set: {
        sessionId: offering.sessionId,
        sessionName,
        sessionStartDate,
        sessionEndDate,
        ...(duration ? { duration } : {})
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
          ...(duration ? { programDuration: duration } : {}),
          ...(academicYearUpdate ? { academicYear: academicYearUpdate } : {})
        }
      }
    );
  }
}
