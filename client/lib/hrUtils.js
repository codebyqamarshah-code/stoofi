/**
 * Pure shared constants and helpers for HR (Departments, Designations, Staff).
 */

export const HR_ROLES = [
  'Teacher',
  'Staff',
  'Admin',
  'Super Admin',
  'Director',
  'Marketer',
  'Accountant',
  'Librarian',
  'Receptionist',
  'Driver',
  'Other'
];

export const DEFAULT_DEPARTMENTS = [
  { _id: 'dept-allied', name: 'Allied Health Sciences Department', code: 'AHS' },
  { _id: 'dept-nursing', name: 'Nursing Sciences Department', code: 'NSG' },
  { _id: 'dept-cs', name: 'Computer Science & IT Department', code: 'CS' },
  { _id: 'dept-bio', name: 'Biological Sciences Department', code: 'BIO' },
  { _id: 'dept-phys', name: 'Physical Sciences Department', code: 'PHY' },
  { _id: 'dept-math', name: 'Mathematics & Statistics Department', code: 'MATH' },
  { _id: 'dept-eng', name: 'English Language & Literature Department', code: 'ENG' },
  { _id: 'dept-urdu', name: 'Urdu & Islamic Studies Department', code: 'URD' },
  { _id: 'dept-pst', name: 'Pakistan Studies & Social Sciences Department', code: 'PST' },
  { _id: 'dept-psych', name: 'Psychology Department', code: 'PSY' },
  { _id: 'dept-comm', name: 'Commerce & Business Studies Department', code: 'COM' },
  { _id: 'dept-arts', name: 'Graphic Designing & Creative Arts Department', code: 'ART' },
  { _id: 'dept-admin', name: 'Administration', code: 'ADMIN' },
  { _id: 'dept-finance', name: 'Finance', code: 'FIN' },
  { _id: 'dept-tech', name: 'Technical & Vocational Education Department', code: 'TECH' },
];

export const DEFAULT_DESIGNATIONS = [
  { _id: 'desig-principal', name: 'Principal', code: 'PRN' },
  { _id: 'desig-vp', name: 'Vice Principal', code: 'VP' },
  { _id: 'desig-hod', name: 'Head of Department (HOD)', code: 'HOD' },
  { _id: 'desig-lecturer', name: 'Lecturer', code: 'LEC' },
  { _id: 'desig-snr-fac', name: 'Senior Faculty', code: 'SFAC' },
  { _id: 'desig-teacher', name: 'Teacher', code: 'TCH' },
  { _id: 'desig-accountant', name: 'Accountant', code: 'ACC' },
  { _id: 'desig-admin-off', name: 'Admin Officer', code: 'AO' },
  { _id: 'desig-it-coord', name: 'IT Coordinator', code: 'ITC' },
  { _id: 'desig-librarian', name: 'Librarian', code: 'LIB' },
  { _id: 'desig-lab-asst', name: 'Lab Assistant', code: 'LAB' },
  { _id: 'desig-clerk', name: 'Clerk', code: 'CLK' },
  { _id: 'desig-receptionist', name: 'Receptionist', code: 'RCP' },
];

/**
 * Unwraps nested axios / Promise.allSettled response arrays cleanly.
 */
export function extractHrArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (Array.isArray(val?.data)) return val.data;
  if (Array.isArray(val?.data?.data)) return val.data.data;
  if (Array.isArray(val?.value)) return val.value;
  if (Array.isArray(val?.value?.data)) return val.value.data;
  if (Array.isArray(val?.value?.data?.data)) return val.value.data.data;
  return [];
}

/**
 * Normalizes an HR Code (Department / Designation) to trimmed uppercase.
 */
export function normalizeHrCode(code) {
  return typeof code === 'string' ? code.trim().toUpperCase() : '';
}

/**
 * Matches an existing option in a list by ID first, then case-insensitive name.
 */
export function findHrEntityMatch(list, idVal, nameVal) {
  if (!Array.isArray(list) || list.length === 0) return null;
  if (idVal !== undefined && idVal !== null && String(idVal).trim() !== '') {
    const idStr = String(idVal).trim();
    const byId = list.find(item => String(item?._id || item?.id || '') === idStr);
    if (byId) return byId;
  }
  if (nameVal !== undefined && nameVal !== null && String(nameVal).trim() !== '') {
    const nameLower = String(nameVal).trim().toLowerCase();
    return list.find(item => String(item?.name || '').trim().toLowerCase() === nameLower) || null;
  }
  return null;
}
