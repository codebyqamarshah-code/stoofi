/**
 * Official Academic Utilities for Pak Royal College & Higher Education
 * College Programs: BS Psychology, BS RIT, DPT, FSC Dental, FSC NURSING, FSC OTT
 * Dynamic live data is prioritized from database / API (/class and /section).
 */

export const STANDARD_ACADEMIC_CLASSES = [
  'BS Psychology',
  'BS RIT',
  'DPT',
  'FSC Dental',
  'FSC NURSING',
  'FSC OTT',
];

export const STANDARD_SUBJECTS_LIST = [
  'Anatomy & Physiology',
  'Biochemistry',
  'Pathology',
  'Pharmacology',
  'Microbiology',
  'Clinical Psychology',
  'Radiology & Imaging',
  'Dental Materials',
  'Nursing Fundamentals',
  'Operation Theater Techniques',
  'Medical Ethics',
  'English',
  'Pakistan Studies',
  'Islamic Studies',
];

export const STANDARD_SECTIONS_LIST = [
  'A',
  'B',
  'C',
  'D',
  'E',
];

/**
 * Detects legacy school classes (Class 1-10, Nursery, KG, Prep, etc.)
 * so they are never displayed in this college management system.
 */
export function isSchoolClass(className) {
  if (!className) return false;
  const str = String(className).trim().toLowerCase();
  return /^(playgroup|play group|pg|play|nursery|kg|prep|class\s*\d+|grade\s*\d+|o[-\s]?level|a[-\s]?level)$/i.test(str);
}

export function normalizeClassName(className) {
  if (!className) return '';
  return String(className).trim();
}

export function getAcademicRank(className) {
  if (!className) return 9999;
  const name = String(className).trim().toLowerCase();

  // Top level placeholders
  if (/^(all classes|all class|select class|select\.\.\.)$/i.test(name)) return -1;

  // College Degree & Diploma Ranks
  if (/^bs\s*psychology/i.test(name)) return 10;
  if (/^bs\s*rit/i.test(name)) return 11;
  if (/^bs\b/i.test(name)) return 15;
  if (/^dpt\b/i.test(name)) return 20;
  if (/^pharm\b/i.test(name)) return 25;
  if (/^fsc\s*nursing/i.test(name)) return 30;
  if (/^fsc\s*ott/i.test(name)) return 31;
  if (/^fsc\s*dental/i.test(name)) return 32;
  if (/^fsc\b/i.test(name)) return 35;

  return 50;
}

/**
 * Sorts and filters class list for college management:
 * - Purges deprecated school classes (Class 1-10, Nursery, Prep, etc.)
 * - Deduplicates classes cleanly
 * - Orders by degree / program hierarchy
 */
export function sortClassesAcademic(classList, options = {}) {
  if (!Array.isArray(classList)) return [];

  const { ensureStandardClasses = false } = options;

  let sourceList = [...classList];
  if (ensureStandardClasses) {
    const existing = new Set(
      classList.map(item => {
        const val = typeof item === 'string' ? item : (item?.name || item?.label || item?.value || '');
        return normalizeClassName(val).toLowerCase();
      })
    );
    for (const std of STANDARD_ACADEMIC_CLASSES) {
      if (!existing.has(std.toLowerCase())) {
        sourceList.push({ label: std, value: std, name: std });
      }
    }
  }

  const seen = new Map();
  for (const item of sourceList) {
    if (!item) continue;
    const isString = typeof item === 'string';
    const rawVal = isString ? item : (item.label ?? item.name ?? item.title ?? item.value ?? '');
    const cleanStr = String(rawVal).trim();
    if (!cleanStr) continue;

    // Filter out school classes (Class 1-10, Nursery, KG, Prep)
    if (isSchoolClass(cleanStr)) {
      continue;
    }

    // Preserve "All Classes" or "Select Class" at top
    if (/^(all classes|all class)$/i.test(cleanStr)) {
      seen.set('__all_classes__', isString ? cleanStr : { ...item, label: cleanStr, value: '' });
      continue;
    }

    const normName = normalizeClassName(cleanStr);
    const normKey = normName.toLowerCase();

    const standardizedItem = isString
      ? normName
      : {
          ...item,
          label: normName,
          value: item.value && typeof item.value === 'string' && item.value.length === 24 ? item.value : normName,
          name: normName,
        };

    seen.set(normKey, standardizedItem);
  }

  const uniqueList = Array.from(seen.values());

  return uniqueList.sort((a, b) => {
    const nameA = a?.name || a?.label || a?.title || a?.value || (typeof a === 'string' ? a : '');
    const nameB = b?.name || b?.label || b?.title || b?.value || (typeof b === 'string' ? b : '');
    const rankA = getAcademicRank(nameA);
    const rankB = getAcademicRank(nameB);
    if (rankA !== rankB) {
      return rankA - rankB;
    }
    return String(nameA).localeCompare(String(nameB), undefined, { numeric: true, sensitivity: 'base' });
  });
}

export const AFFILIATION_ORGANIZATION_TYPES = [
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
  'Autonomous Body',
];

export const AFFILIATION_AUTHORIZATION_STATUSES = [
  'Approved',
  'Affiliated',
  'Pending',
  'Pending Renewal',
  'Conditional',
  'Suspended',
];

export const ACTIVE_AFFILIATION_STATUSES = ['Approved', 'Affiliated'];

const AFFILIATION_STRING_FIELDS = [
  'type',
  'approvalReference',
  'verificationEvidence',
  'validityFrom',
  'validityTo',
  'contactPerson',
  'contactPhone',
  'contactEmail',
  'address',
  'authorizationStatus',
];

/**
 * Validates and normalizes an Affiliation create/update payload.
 */
export function buildAffiliationPayload(body, { partial = false } = {}) {
  const payload = {};

  if (!partial || body?.name !== undefined) {
    const trimmedName = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!trimmedName) {
      return { error: 'Awarding Body name and code are required.' };
    }
    payload.name = trimmedName;
  }

  if (!partial || body?.code !== undefined) {
    const normalizedCode = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!normalizedCode) {
      return { error: 'Awarding Body name and code are required.' };
    }
    payload.code = normalizedCode;
  }

  for (const field of AFFILIATION_STRING_FIELDS) {
    if (body?.[field] !== undefined) {
      payload[field] = typeof body[field] === 'string' ? body[field].trim() : '';
    } else if (!partial) {
      if (field === 'type') payload.type = 'Technical Board';
      else if (field === 'authorizationStatus') payload.authorizationStatus = 'Approved';
      else payload[field] = '';
    }
  }

  if (!partial && !payload.type) payload.type = 'Technical Board';
  if (!partial && !payload.authorizationStatus) payload.authorizationStatus = 'Approved';

  if (body?.isActive !== undefined) {
    payload.isActive = Boolean(body.isActive);
  } else if (!partial) {
    payload.isActive = true;
  }

  if (payload.validityFrom && payload.validityTo && payload.validityFrom > payload.validityTo) {
    return { error: 'Validity start date must be before end date.' };
  }

  return { data: payload };
}

/**
 * Formats an ISO (YYYY-MM-DD) or standard date string into DD/MM/YYYY for display.
 */
export function formatSessionDateDMY(val) {
  if (!val) return '';
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return '';
    val = val.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (!str) return '';

  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
  }

  const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[1].padStart(2, '0')}/${dmyMatch[2].padStart(2, '0')}/${dmyMatch[3]}`;
  }

  return str;
}

export const PROGRAM_DURATION_OPTIONS = [
  '5 Year',
  '4 Year',
  '2 Year',
  '1 Year',
  '6 Months',
  '3 Months',
  '2 Months',
  '1 Month',
];

const DURATION_SYNONYMS = {
  '5 years': '5 Year',
  '5 year': '5 Year',
  '4 years': '4 Year',
  '4 year': '4 Year',
  '2 years': '2 Year',
  '2 year': '2 Year',
  '1 years': '1 Year',
  '1 year': '1 Year',
  '6 months': '6 Months',
  '6 month': '6 Months',
  '3 months': '3 Months',
  '3 month': '3 Months',
  '2 months': '2 Months',
  '2 month': '2 Months',
  '1 months': '1 Month',
  '1 month': '1 Month',
};

/**
 * Normalizes a program duration value to the canonical list when matched.
 */
export function normalizeProgramDuration(val) {
  if (!val) return '';
  const cleaned = String(val).trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const mapped = DURATION_SYNONYMS[cleaned.toLowerCase()];
  return mapped || cleaned;
}

/**
 * Computes YYYY-MM-DD end date from a start date and program duration.
 */
export function calculateSessionEndFromDuration(startIso, duration) {
  if (!startIso || !duration) return '';
  const m = String(startIso).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const dt = new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  if (Number.isNaN(dt.getTime())) return '';

  const norm = normalizeProgramDuration(duration);
  const yearMatch = norm.match(/^(\d+)\s*Year/i);
  const monthMatch = norm.match(/^(\d+)\s*Month/i);
  if (yearMatch) {
    dt.setUTCFullYear(dt.getUTCFullYear() + parseInt(yearMatch[1], 10));
  } else if (monthMatch) {
    dt.setUTCMonth(dt.getUTCMonth() + parseInt(monthMatch[1], 10));
  } else {
    return '';
  }
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Splits a full student name cleanly into firstName, lastName, and fullName.
 */
export function splitStudentName(rawName, explicitLastName = '') {
  const full = String(rawName || '').trim().replace(/\s+/g, ' ');
  const extraLast = String(explicitLastName || '').trim();
  if (!full) {
    return { firstName: '', lastName: extraLast, fullName: extraLast };
  }
  if (extraLast) {
    return { firstName: full, lastName: extraLast, fullName: `${full} ${extraLast}`.trim() };
  }
  const parts = full.split(' ');
  const firstName = parts[0] || '';
  const lastName = parts.slice(1).join(' ');
  return { firstName, lastName, fullName: full };
}

/**
 * Extracts a 4-digit year integer (19xx/20xx) from a year string, date, or ADM25/PRC26 code.
 */
export function extractYearNumber(value, { allowAdmPrefix = false } = {}) {
  if (value === undefined || value === null || value === '') return null;
  const str = String(value).trim();
  if (!str) return null;

  const fullMatch = str.match(/(?:19|20)\d{2}/);
  if (fullMatch) return parseInt(fullMatch[0], 10);

  if (allowAdmPrefix) {
    const codeMatch = str.match(/^(?:ADM|PRC|STD)[A-Z-]*(\d{2})\d{3,}/i);
    if (codeMatch) return 2000 + parseInt(codeMatch[1], 10);
  }
  return null;
}

/**
 * Parses a year pair like "2025 - 2026", "2025-27", or "2025–2027" into { startYear, endYear, text }.
 */
export function parseSessionYearPair(value) {
  if (!value) return null;
  const str = String(value).trim();
  const match = str.match(/((?:19|20)\d{2})\s*[-–—\/]+\s*(\d{2,4})/);
  if (!match) return null;
  const startYear = parseInt(match[1], 10);
  let endYear = parseInt(match[2], 10);
  if (match[2].length === 2) {
    endYear = Math.floor(startYear / 100) * 100 + endYear;
  }
  if (!Number.isFinite(startYear) || !Number.isFinite(endYear) || endYear < startYear) return null;
  return {
    startYear,
    endYear,
    text: startYear === endYear ? String(startYear) : `${startYear} - ${endYear}`
  };
}

/**
 * Extracts whole-year span (>= 1) from programDuration for deriving default session end year.
 */
export function getSessionYearSpan(programDuration) {
  const norm = normalizeProgramDuration(programDuration) || String(programDuration || '').trim();
  const yearMatch = norm.match(/^(\d+)\s*Year/i);
  if (yearMatch) {
    const yrs = parseInt(yearMatch[1], 10);
    if (yrs >= 1) return yrs;
  }
  return 1;
}

/**
 * Computes default ISO session start/end dates from a start year & program duration.
 */
export function buildDefaultSessionDates(startYear, programDuration = '') {
  const yr = extractYearNumber(startYear);
  if (!yr) return { sessionStartDate: '', sessionEndDate: '' };
  const sessionStartDate = `${yr}-08-01`;
  const dur = normalizeProgramDuration(programDuration) || '1 Year';
  const sessionEndDate = calculateSessionEndFromDuration(sessionStartDate, dur) || `${yr + 1}-06-30`;
  return { sessionStartDate, sessionEndDate };
}

/**
 * Decides the student/offering canonical years-only session string (e.g. "2025 - 2026").
 * Guards against stale cross-year offering strings (e.g. 2026-2027 on a 2025 student).
 */
export function deriveSessionRangeLabel(rec = {}) {
  if (!rec || typeof rec !== 'object') {
    const y = new Date().getFullYear();
    return `${y} - ${y + 1}`;
  }

  const durRaw = rec.programDuration || rec.duration || '';
  const span = getSessionYearSpan(durRaw);

  const startRaw = String(rec.sessionStartDate || rec.sessionId?.startDate || '').trim();
  const endRaw = String(rec.sessionEndDate || rec.sessionId?.endDate || '').trim();
  const startYearFromDate = extractYearNumber(startRaw);
  const endYearFromDate = extractYearNumber(endRaw);
  const dateRangeText =
    startYearFromDate && endYearFromDate
      ? endYearFromDate > startYearFromDate
        ? `${startYearFromDate} - ${endYearFromDate}`
        : span > 1
          ? `${startYearFromDate} - ${startYearFromDate + span}`
          : String(startYearFromDate)
      : '';

  const academicStartYear =
    extractYearNumber(rec.academicYear) ||
    extractYearNumber(rec.admissionNo || rec.admissionNumber, { allowAdmPrefix: true });

  const sessionPair = parseSessionYearPair(rec.sessionName);
  const academicPair = parseSessionYearPair(rec.academicYear);

  // If explicit sessionName has a year pair and does NOT conflict with academicYear/dates from a different year
  if (sessionPair) {
    const conflictsWithAcademic =
      academicStartYear &&
      !academicPair &&
      sessionPair.startYear !== academicStartYear &&
      (!startYearFromDate || startYearFromDate === academicStartYear);

    if (!conflictsWithAcademic) {
      return sessionPair.text;
    }
  }

  if (dateRangeText && (!academicStartYear || academicPair || startYearFromDate === academicStartYear)) {
    return dateRangeText;
  }

  if (academicPair) {
    return academicPair.text;
  }

  const startYear =
    startYearFromDate ||
    extractYearNumber(rec.academicYear) ||
    extractYearNumber(rec.sessionName) ||
    extractYearNumber(rec.admissionNo || rec.admissionNumber, { allowAdmPrefix: true }) ||
    extractYearNumber(rec.admissionDate || rec.joiningDate) ||
    new Date().getFullYear();

  return `${startYear} - ${startYear + span}`;
}

/**
 * Shared UI helper to keep academicYear, programDuration, sessionStartDate, sessionEndDate, and sessionName in sync.
 */
export function syncStudentSessionState(prev, field, rawValue) {
  const next = { ...prev, [field]: rawValue };

  if (field === 'academicYear' || field === 'admissionYear') {
    const yr = extractYearNumber(rawValue);
    const pair = parseSessionYearPair(rawValue);
    if (pair) {
      next.sessionStartDate = String(pair.startYear);
      next.sessionEndDate = String(pair.endYear);
      next.sessionName = pair.text;
    } else if (yr) {
      const span = getSessionYearSpan(next.programDuration);
      next.sessionStartDate = String(yr);
      next.sessionEndDate = String(yr + span);
      next.sessionName = `${yr} - ${yr + span}`;
    }
    return next;
  }

  if (field === 'programDuration') {
    const dur = normalizeProgramDuration(rawValue) || rawValue;
    next.programDuration = dur;
    const startYear =
      extractYearNumber(next.sessionStartDate) ||
      extractYearNumber(next.academicYear || next.admissionYear) ||
      extractYearNumber(next.admissionNo, { allowAdmPrefix: true });
    if (startYear) {
      const span = getSessionYearSpan(dur);
      const endYr = startYear + span;
      next.sessionStartDate = next.sessionStartDate && /^\d{4}-\d{2}-\d{2}/.test(next.sessionStartDate)
        ? next.sessionStartDate
        : String(startYear);
      next.sessionEndDate = /^\d{4}-\d{2}-\d{2}/.test(String(next.sessionStartDate || ''))
        ? (calculateSessionEndFromDuration(next.sessionStartDate, dur) || String(endYr))
        : String(endYr);
      const finalEndYear = extractYearNumber(next.sessionEndDate) || endYr;
      next.sessionName = finalEndYear > startYear ? `${startYear} - ${finalEndYear}` : `${startYear} - ${endYr}`;
    }
    return next;
  }

  if (field === 'sessionStartDate') {
    const nextStart = String(rawValue || '').trim();
    next.sessionStartDate = nextStart;
    const startYear = extractYearNumber(nextStart);
    if (startYear) {
      if ('academicYear' in next) next.academicYear = String(startYear);
      if ('admissionYear' in next) next.admissionYear = String(startYear);
      const span = getSessionYearSpan(next.programDuration);
      if (/^\d{4}-\d{2}-\d{2}$/.test(nextStart) && next.programDuration) {
        next.sessionEndDate = calculateSessionEndFromDuration(nextStart, next.programDuration) || String(startYear + span);
      } else {
        const curEnd = extractYearNumber(next.sessionEndDate);
        if (!curEnd || curEnd < startYear || Boolean(next.programDuration)) {
          next.sessionEndDate = String(startYear + span);
        }
      }
      const endYear = extractYearNumber(next.sessionEndDate) || (startYear + span);
      next.sessionName = endYear > startYear ? `${startYear} - ${endYear}` : `${startYear} - ${startYear + span}`;
    }
    return next;
  }

  if (field === 'sessionEndDate') {
    const nextEnd = String(rawValue || '').trim();
    next.sessionEndDate = nextEnd;
    const startYear =
      extractYearNumber(next.sessionStartDate) ||
      extractYearNumber(next.academicYear || next.admissionYear);
    const endYear = extractYearNumber(nextEnd);
    if (startYear && endYear) {
      next.sessionName = endYear > startYear ? `${startYear} - ${endYear}` : String(startYear);
    }
    return next;
  }

  if (field === 'sessionName') {
    const pair = parseSessionYearPair(rawValue);
    const yr = pair?.startYear || extractYearNumber(rawValue);
    if (yr) {
      if ('academicYear' in next) {
        next.academicYear = String(yr);
      }
      if ('admissionYear' in next) {
        next.admissionYear = String(yr);
      }
      if (pair) {
        next.sessionStartDate = String(pair.startYear);
        next.sessionEndDate = String(pair.endYear);
      } else {
        const startYrFromDate = extractYearNumber(next.sessionStartDate);
        if (startYrFromDate && startYrFromDate !== yr) {
          next.sessionStartDate = String(yr);
          next.sessionEndDate = '';
        }
      }
    }
    return next;
  }

  return next;
}

/**
 * Resolves formatted Session Start, Session End, duration, years-only card label (yearsText), and full rangeText.
 */
export function getSessionRangeInfo(rec) {
  if (!rec) {
    const y = new Date().getFullYear();
    const defaultYears = `${y} - ${y + 1}`;
    return {
      startRaw: '',
      endRaw: '',
      startDisplay: '',
      endDisplay: '',
      yearsText: defaultYears,
      rangeText: defaultYears,
      hasDates: false,
      duration: ''
    };
  }

  const startRaw = String(rec.sessionStartDate || rec.sessionId?.startDate || '').trim();
  const endRaw = String(rec.sessionEndDate || rec.sessionId?.endDate || '').trim();
  const startDisplay = formatSessionDateDMY(startRaw);
  const endDisplay = formatSessionDateDMY(endRaw);
  const yearsText = deriveSessionRangeLabel(rec);
  const rawDuration = rec.programDuration || rec.duration || '';
  const duration = normalizeProgramDuration(rawDuration) || String(rawDuration || '').trim();

  let rangeText = yearsText;
  if (startDisplay && endDisplay) {
    rangeText = `${startDisplay} – ${endDisplay}`;
  } else if (startDisplay) {
    rangeText = `Start: ${startDisplay}`;
  } else if (endDisplay) {
    rangeText = `End: ${endDisplay}`;
  }

  return {
    startRaw,
    endRaw,
    startDisplay,
    endDisplay,
    yearsText,
    rangeText,
    hasDates: Boolean(startDisplay || endDisplay),
    duration
  };
}

/**
 * Normalizes admission documents array to match StudentEnrollment Mongoose schema.
 */
export function normalizeEnrollmentDocuments(rawDocs) {
  if (!Array.isArray(rawDocs)) return [];
  const validStatuses = ['Pending', 'Submitted', 'Verified', 'Exempted', 'Rejected'];
  const validReqs = ['Required', 'Optional', 'Not Applicable'];
  return rawDocs
    .filter(Boolean)
    .map((d, idx) => {
      const name = String(d?.name || d?.docType || `Document ${idx + 1}`).trim();
      const key = String(
        d?.key ||
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '') ||
          `doc_${idx + 1}`
      );
      const rawStatus = String(d?.status || '').trim();
      let status = validStatuses.includes(rawStatus) ? rawStatus : 'Pending';
      if (d?.verified && status === 'Pending') status = 'Verified';
      return {
        name,
        key,
        fileUrl: String(d?.fileUrl || d?.documentUrl || d?.preview || ''),
        requirementType: validReqs.includes(d?.requirementType) ? d.requirementType : 'Required',
        status,
        verificationOfficer: String(d?.verificationOfficer || ''),
        ...(status === 'Verified' ? { verifiedAt: d?.verifiedAt || new Date() } : {}),
        rejectionReason: String(d?.rejectionReason || '')
      };
    });
}

/**
 * Normalizes previousQualifications / qualifications array for StudentEnrollment schema.
 */
export function normalizeEnrollmentQualifications(rawQuals) {
  if (!Array.isArray(rawQuals)) return [];
  const validResults = ['Passed', 'Result Awaiting', 'Compartment'];
  return rawQuals
    .filter(Boolean)
    .map((q) => {
      const num = (v) => {
        const parsed = parseFloat(String(v ?? '').replace(/[^0-9.-]/g, ''));
        return Number.isFinite(parsed) ? parsed : 0;
      };
      return {
        qualification: String(q?.qualification || ''),
        institute: String(q?.institute || q?.institution || ''),
        awardingBody: String(q?.awardingBody || ''),
        passingYear: String(q?.passingYear || q?.completionYear || ''),
        rollNo: String(q?.rollNo || q?.rollNumber || ''),
        totalMarks: num(q?.totalMarks),
        obtainedMarks: num(q?.obtainedMarks),
        percentage: num(q?.percentage),
        grade: String(q?.grade || ''),
        resultStatus: validResults.includes(q?.resultStatus) ? q.resultStatus : 'Passed',
        documentUrl: String(q?.documentUrl || '')
      };
    });
}

/**
 * Normalizes StudentEnrollment admissionType and shift enums.
 */
export function normalizeEnrollmentAdmissionType(val) {
  const s = String(val || '').trim();
  if (s === 'Transfer') return 'Transfer / Migration';
  const allowed = ['Regular', 'Private', 'Transfer', 'Transfer / Migration', 'Self-Finance', 'Readmission', 'Scholarship'];
  return allowed.includes(s) ? s : 'Regular';
}

export function normalizeEnrollmentShift(val) {
  const s = String(val || '').trim();
  return ['Morning', 'Evening', 'Weekend'].includes(s) ? s : 'Morning';
}
