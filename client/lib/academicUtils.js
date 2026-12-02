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
  'University',
  'Council',
  'Vocational Agency',
  'Institute',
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
 * Resolves formatted Session Start, Session End, duration, and fallback display text for ID cards & UI.
 */
export function getSessionRangeInfo(rec) {
  if (!rec) {
    return {
      startRaw: '',
      endRaw: '',
      startDisplay: '',
      endDisplay: '',
      rangeText: '2026–2027',
      hasDates: false,
      duration: ''
    };
  }

  const startRaw = String(rec.sessionStartDate || rec.sessionId?.startDate || '').trim();
  const endRaw = String(rec.sessionEndDate || rec.sessionId?.endDate || '').trim();
  const startDisplay = formatSessionDateDMY(startRaw);
  const endDisplay = formatSessionDateDMY(endRaw);
  const fallback = String(rec.sessionName || rec.academicYear || '2026–2027').trim();
  const rawDuration = rec.programDuration || rec.duration || '';
  const duration = normalizeProgramDuration(rawDuration) || String(rawDuration || '').trim();

  let rangeText = fallback;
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
    rangeText,
    hasDates: Boolean(startDisplay || endDisplay),
    duration
  };
}
