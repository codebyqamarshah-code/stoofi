// Shared timezone-safe attendance utilities (institution timezone: Asia/Karachi, UTC+5)

export const SCHOOL_TIMEZONE = 'Asia/Karachi';

export function getKarachiDateString(input = new Date()) {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const isoDateOnly = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoDateOnly) return isoDateOnly[1];
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) {
    return getKarachiDateString(new Date());
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHOOL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

export function getKarachiDayRange(dateInput = new Date()) {
  const dateStr = getKarachiDateString(dateInput);
  return {
    dateStr,
    start: new Date(`${dateStr}T00:00:00.000+05:00`),
    end: new Date(`${dateStr}T23:59:59.999+05:00`),
    normalizedDate: new Date(`${dateStr}T12:00:00.000+05:00`)
  };
}

export function getKarachiMonthRange(year, month1Based) {
  const y = Number(year);
  const m = Number(month1Based);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  return {
    billingMonth: `${y}-${mm}`,
    start: new Date(`${y}-${mm}-01T00:00:00.000+05:00`),
    end: new Date(`${y}-${mm}-${dd}T23:59:59.999+05:00`),
    daysInMonth: lastDay
  };
}

export function getKarachiDayOfMonth(dateInput) {
  const dateStr = getKarachiDateString(dateInput);
  const parts = dateStr.split('-');
  return parseInt(parts[2], 10);
}

export function normalizeAttendanceStatus(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'present' || s === 'p') return 'Present';
  if (s === 'absent' || s === 'a') return 'Absent';
  if (s === 'late' || s === 'l') return 'Late';
  if (s === 'half day' || s === 'halfday' || s === 'half' || s === 'f') return 'Half Day';
  if (s === 'holiday' || s === 'h') return 'Holiday';
  return 'Present';
}

export function getAttendanceCode(status) {
  const norm = normalizeAttendanceStatus(status);
  if (norm === 'Present') return 'P';
  if (norm === 'Absent') return 'A';
  if (norm === 'Late') return 'L';
  if (norm === 'Half Day') return 'F';
  if (norm === 'Holiday') return 'H';
  return '-';
}

export function escapeRegex(val = '') {
  return String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
