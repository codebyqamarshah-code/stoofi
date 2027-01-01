// lib/routeProtection.js
// Centralised client-side route-access and permission enforcement.
// Backend APIs remain strictly enforced via authorizeFeesRequest().

export const DEFAULT_FEES_ROLE_MATRIX = {
  'Super Admin': {
    view: true, configure: true, assign: true, invoice: true, collect: true,
    receipt: true, bankVerify: true, discount: true, fineWaive: true,
    carryForward: true, cancelInvoice: true, reversePayment: true, reports: true,
    maxDiscountAmount: 1000000
  },
  Admin: {
    view: true, configure: true, assign: true, invoice: true, collect: true,
    receipt: true, bankVerify: true, discount: true, fineWaive: true,
    carryForward: true, cancelInvoice: true, reversePayment: true, reports: true,
    maxDiscountAmount: 1000000
  },
  Accountant: {
    view: true, configure: true, assign: true, invoice: true, collect: true,
    receipt: true, bankVerify: true, discount: true, fineWaive: true,
    carryForward: true, cancelInvoice: false, reversePayment: false, reports: true,
    maxDiscountAmount: 10000
  },
  'Finance Manager': {
    view: true, configure: true, assign: true, invoice: true, collect: true,
    receipt: true, bankVerify: true, discount: true, fineWaive: true,
    carryForward: true, cancelInvoice: true, reversePayment: true, reports: true,
    maxDiscountAmount: 100000
  },
  Cashier: {
    view: true, configure: false, assign: false, invoice: false, collect: true,
    receipt: true, bankVerify: false, discount: false, fineWaive: false,
    carryForward: false, cancelInvoice: false, reversePayment: false, reports: true,
    maxDiscountAmount: 0
  }
};

// Granular Fees route -> required permission key mapping
export function getRequiredFeesPermission(pathname = '') {
  const clean = String(pathname || '').split('?')[0].replace(/\/+$/, '') || '/';
  if (clean === '/dashboard/fees') return 'view';
  if (clean.startsWith('/dashboard/fees/collection')) return 'collect';
  if (clean.startsWith('/dashboard/fees/group')) return 'configure';
  if (clean.startsWith('/dashboard/fees/type')) return 'configure';
  if (clean.startsWith('/dashboard/fees/structure')) return 'configure';
  if (clean.startsWith('/dashboard/fees/assignments')) return 'assign';
  if (clean.startsWith('/dashboard/fees/invoice')) return 'invoice';
  if (clean.startsWith('/dashboard/fees/bank-payment')) return 'bankVerify';
  if (clean.startsWith('/dashboard/fees/carry-forward')) return 'carryForward';
  if (clean.startsWith('/dashboard/report/fees')) return 'reports';
  if (clean.startsWith('/dashboard/settings/fees')) return 'configure';
  if (clean.startsWith('/dashboard/roles/due-fees-permission')) return 'SUPER_OR_ADMIN_ONLY';
  return null;
}

function getEffectiveFeesPerms(role, feesMatrix = null) {
  return {
    ...(DEFAULT_FEES_ROLE_MATRIX[role] || {}),
    ...(feesMatrix?.[role] || {})
  };
}

// Routes that are strictly forbidden for Teacher
const TEACHER_BLOCKED = [
  '/dashboard/ai-paper-generator/settings',
  '/dashboard/settings',
  '/dashboard/setup',
  '/dashboard/users',
  '/dashboard/fees',
  '/dashboard/payroll',
  '/dashboard/staff',
  '/dashboard/expense',
  '/dashboard/income',
  '/dashboard/chart-of-account',
  '/dashboard/bank-account',
  '/dashboard/roles',
  '/dashboard/admin',
  '/dashboard/report/fees',
  '/dashboard/report/accounts',
  '/dashboard/accountant',
];

const STUDENT_ALLOWED = [
  '/dashboard/student',
  '/dashboard/profile',
  '/dashboard/notifications',
  '/dashboard/utilities',
  '/dashboard/labs',
];

const TEACHER_ALLOWED = [
  '/dashboard/ai-paper-generator',
  '/dashboard/profile',
  '/dashboard/teacher',
  '/dashboard/homework',
  '/dashboard/students',
  '/dashboard/classes',
  '/dashboard/sections',
  '/dashboard/examination',
  '/dashboard/notifications',
  '/dashboard/utilities',
  '/dashboard/transport',
  '/dashboard/library',
  '/dashboard/leave',
  '/dashboard/student/timetable',
  '/dashboard/marks-register',
  '/dashboard/academics',
  '/dashboard/study',
  '/dashboard/labs',
  '/dashboard/lesson-plan',
  '/dashboard/teacher-evaluation',
  '/dashboard/dormitory',
  '/dashboard/module',
  '/dashboard/virtual-class',
  '/dashboard/behaviour',
  '/dashboard/teachers',
  '/dashboard/parents',
];

const ACCOUNTANT_ALLOWED_PREFIXES = [
  '/dashboard/accountant',
  '/dashboard/fees',
  '/dashboard/report/fees',
  '/dashboard/report/accounts',
  '/dashboard/accounts',
  '/dashboard/profile',
  '/dashboard/notifications',
  '/dashboard/utilities',
];

const ACCOUNTANT_BLOCKED = [
  '/dashboard/ai-paper-generator',
  '/dashboard/admin',
  '/dashboard/teacher',
  '/dashboard/student',
  '/dashboard/roles',
  '/dashboard/settings/super-admin',
  '/dashboard/settings',
  '/dashboard/academics',
  '/dashboard/examination',
  '/dashboard/lesson-plan',
  '/dashboard/homework',
  '/dashboard/dormitory',
  '/dashboard/virtual-class',
];

const FINANCE_MANAGER_ALLOWED_PREFIXES = [
  '/dashboard/fees',
  '/dashboard/report/fees',
  '/dashboard/report/accounts',
  '/dashboard/accountant',
  '/dashboard/accounts',
  '/dashboard/students',
  '/dashboard/profile',
  '/dashboard/notifications',
  '/dashboard/utilities',
];

const FINANCE_MANAGER_BLOCKED = [
  '/dashboard/ai-paper-generator',
  '/dashboard/admin',
  '/dashboard/teacher',
  '/dashboard/student',
  '/dashboard/roles',
  '/dashboard/settings',
  '/dashboard/users',
  '/dashboard/academics',
  '/dashboard/examination',
  '/dashboard/lesson-plan',
  '/dashboard/homework',
  '/dashboard/dormitory',
  '/dashboard/virtual-class',
];

// Least-privilege Cashier allowlist (only counter collection, receipts & permitted student-fee lookup)
const CASHIER_ALLOWED_PREFIXES = [
  '/dashboard/fees/collection',
  '/dashboard/report/fees/payment',
  '/dashboard/students',
  '/dashboard/profile',
  '/dashboard/notifications',
];

const CASHIER_EXACT_ROUTES = [
  '/dashboard',
  '/dashboard/',
  '/dashboard/fees',
  '/dashboard/report/fees',
];

/**
 * Returns true if the given authenticated role (and optional live fees matrix)
 * may access the given pathname. Unknown or unmapped roles are denied by default.
 */
export function isRouteAllowed(role, pathname, feesMatrix = null) {
  if (!role || !pathname) return false;
  const cleanPath = String(pathname).split('?')[0];

  // Strict AI Paper Generator role gate: ONLY Super Admin, Admin, and Teacher (Settings: Admin/Super Admin only)
  if (cleanPath === '/dashboard/ai-paper-generator' || cleanPath.startsWith('/dashboard/ai-paper-generator/')) {
    if (role === 'Super Admin' || role === 'Admin') return true;
    if (role === 'Teacher') {
      return !cleanPath.startsWith('/dashboard/ai-paper-generator/settings');
    }
    return false;
  }

  // Super Admin: full unrestricted access
  if (role === 'Super Admin') return true;

  // Admin: unrestricted except super-admin-only system controls
  if (role === 'Admin') {
    if (cleanPath.startsWith('/dashboard/settings/super-admin')) return false;
    const reqPerm = getRequiredFeesPermission(cleanPath);
    if (reqPerm && reqPerm !== 'SUPER_OR_ADMIN_ONLY') {
      const perms = getEffectiveFeesPerms('Admin', feesMatrix);
      if (perms[reqPerm] === false) return false;
    }
    return true;
  }

  // Finance Manager: explicitly authorized financial, approval & reporting routes only
  if (role === 'Finance Manager') {
    if (cleanPath === '/dashboard' || cleanPath === '/dashboard/') return true;
    if (FINANCE_MANAGER_BLOCKED.some(b => cleanPath.startsWith(b))) return false;
    const reqPerm = getRequiredFeesPermission(cleanPath);
    if (reqPerm === 'SUPER_OR_ADMIN_ONLY') return false;
    if (reqPerm) {
      const perms = getEffectiveFeesPerms('Finance Manager', feesMatrix);
      return perms[reqPerm] === true;
    }
    return FINANCE_MANAGER_ALLOWED_PREFIXES.some(a => cleanPath.startsWith(a));
  }

  // Accountant: financial portal & RBAC-authorized fees routes only
  if (role === 'Accountant') {
    if (cleanPath === '/dashboard' || cleanPath === '/dashboard/') return true;
    if (ACCOUNTANT_BLOCKED.some(b => cleanPath.startsWith(b))) return false;
    const reqPerm = getRequiredFeesPermission(cleanPath);
    if (reqPerm === 'SUPER_OR_ADMIN_ONLY') return false;
    if (reqPerm) {
      const perms = getEffectiveFeesPerms('Accountant', feesMatrix);
      return perms[reqPerm] === true;
    }
    return ACCOUNTANT_ALLOWED_PREFIXES.some(a => cleanPath.startsWith(a));
  }

  // Cashier: strictly fee collection, receipts, daily payment report, & student-fee lookup
  if (role === 'Cashier') {
    if (CASHIER_EXACT_ROUTES.includes(cleanPath)) {
      const reqPerm = getRequiredFeesPermission(cleanPath);
      if (reqPerm) {
        const perms = getEffectiveFeesPerms('Cashier', feesMatrix);
        return perms[reqPerm] === true;
      }
      return true;
    }
    const reqPerm = getRequiredFeesPermission(cleanPath);
    if (reqPerm) {
      if (reqPerm === 'SUPER_OR_ADMIN_ONLY') return false;
      const perms = getEffectiveFeesPerms('Cashier', feesMatrix);
      if (perms[reqPerm] !== true) return false;
      // Even if a Cashier report/view flag is true, restrict to allowed paths
      if (cleanPath.startsWith('/dashboard/report/fees') && !cleanPath.startsWith('/dashboard/report/fees/payment')) {
        return false;
      }
    }
    return CASHIER_ALLOWED_PREFIXES.some(a => cleanPath.startsWith(a));
  }

  // Teacher
  if (role === 'Teacher') {
    if (cleanPath === '/dashboard' || cleanPath === '/dashboard/') return true;
    if (TEACHER_BLOCKED.some(b => cleanPath.startsWith(b))) return false;
    return TEACHER_ALLOWED.some(a => cleanPath.startsWith(a));
  }

  // Student / Parent
  if (role === 'Student' || role === 'Parent') {
    if (cleanPath === '/dashboard' || cleanPath === '/dashboard/') return true;
    if (cleanPath.startsWith('/dashboard/fees')) return false;
    return STUDENT_ALLOWED.some(a => cleanPath.startsWith(a));
  }

  // Deny-by-default for any unknown or unmapped roles (e.g. Librarian, Staff, Guest)
  const safeBaseline = ['/dashboard', '/dashboard/', '/dashboard/profile', '/dashboard/notifications'];
  return safeBaseline.includes(cleanPath);
}

export function getDefaultHomeRoute(role) {
  if (role === 'Student' || role === 'Parent') return '/dashboard/student';
  if (role === 'Teacher') return '/dashboard/teacher';
  if (role === 'Cashier') return '/dashboard/fees/collection';
  if (role === 'Accountant') return '/dashboard/accountant';
  if (role === 'Finance Manager') return '/dashboard/fees';
  return '/dashboard';
}
