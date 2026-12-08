import mongoose from 'mongoose';
import {
  FeesGroup,
  FeesType,
  FeeStructure,
  StudentFeeAssignment,
  FeesInvoice,
  FeePayment,
  PaymentAllocation,
  PaymentReceipt,
  StudentFeeLedger,
  BankPayment,
  FeeDiscount,
  FeeCarryForwardBatch,
  FeeSequence,
  FinancialAuditLog,
  Student,
  Program,
  ProgramOffering,
  AcademicSession,
  Setting,
  Income,
  BankAccount
} from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';

// =========================================================================
// 1. INTEGER PAISA FINANCIAL ARITHMETIC (NO FLOATING-POINT DRIFT)
// =========================================================================

export function toPaisa(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaisa(paisa) {
  const num = Number(paisa);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num) / 100;
}

export function roundMoney(val) {
  return fromPaisa(toPaisa(val));
}

export function sumMoney(values = []) {
  const totalPaisa = values.reduce((acc, v) => acc + toPaisa(v), 0);
  return fromPaisa(totalPaisa);
}

export function deriveInvoiceStatus({
  netPayable,
  totalPaid,
  balance,
  dueDate,
  currentStatus,
  approvedDiscount = 0
}) {
  const raw = String(currentStatus || '').trim();
  if (raw === 'Draft' || raw === 'Cancelled') return raw;

  const netP = toPaisa(netPayable);
  const paidP = toPaisa(totalPaid);
  const balP = toPaisa(balance);

  if (balP <= 0 && (paidP > 0 || netP === 0 || toPaisa(approvedDiscount) > 0 || raw.toLowerCase() === 'paid')) {
    return 'Paid';
  }
  if (paidP > 0 && balP > 0) {
    return 'Partial';
  }
  if (dueDate) {
    const due = new Date(dueDate);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    if (!Number.isNaN(due.getTime()) && due < todayStart && balP > 0) {
      return 'Overdue';
    }
  }
  return 'Unpaid';
}

/**
 * Authoritative Invoice Financial Calculation:
 * Net Payable = Invoice Subtotal - Approved Discount + Applicable Fine
 * Outstanding Balance = Net Payable - Allocated Confirmed Payments - Applicable Credits
 */
export function computeInvoiceTotals({
  subtotal,
  amount,
  waiver = 0,
  approvedDiscount,
  fine = 0,
  applicableFine,
  paid = 0,
  allocatedPaid,
  creditApplied = 0,
  dueDate = null,
  status = 'Unpaid'
}) {
  const subVal = subtotal !== undefined && subtotal !== null && Number(subtotal) > 0
    ? subtotal
    : (amount ?? 0);
  const subP = Math.max(0, toPaisa(subVal));
  const discP = Math.max(0, toPaisa(approvedDiscount !== undefined ? approvedDiscount : waiver));
  const fineP = Math.max(0, toPaisa(applicableFine !== undefined ? applicableFine : fine));
  const netP = Math.max(0, subP - discP + fineP);

  const paidP = Math.max(0, toPaisa(allocatedPaid !== undefined ? allocatedPaid : paid));
  const creditP = Math.max(0, toPaisa(creditApplied));
  const settledP = paidP + creditP;
  const balP = Math.max(0, netP - settledP);
  const excessCreditP = Math.max(0, settledP - netP);

  const subtotalOut = fromPaisa(subP);
  const discountOut = fromPaisa(discP);
  const fineOut = fromPaisa(fineP);
  const netOut = fromPaisa(netP);
  const paidOut = fromPaisa(paidP);
  const creditOut = fromPaisa(creditP);
  const balanceOut = fromPaisa(balP);

  const nextStatus = deriveInvoiceStatus({
    netPayable: netOut,
    totalPaid: fromPaisa(settledP),
    balance: balanceOut,
    dueDate,
    currentStatus: status,
    approvedDiscount: discountOut
  });

  return {
    subtotal: subtotalOut,
    amount: subtotalOut,
    approvedDiscount: discountOut,
    waiver: discountOut,
    applicableFine: fineOut,
    fine: fineOut,
    netPayable: netOut,
    paid: paidOut,
    allocatedPaid: paidOut,
    creditApplied: creditOut,
    balance: balanceOut,
    outstandingBalance: balanceOut,
    excessCredit: fromPaisa(excessCreditP),
    status: nextStatus
  };
}

export function parseFlexibleDate(val, fallback = new Date()) {
  if (!val) return fallback;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return fallback;

    const dmyMatch = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmyMatch) {
      const day = parseInt(dmyMatch[1], 10);
      const month = parseInt(dmyMatch[2], 10) - 1;
      const year = parseInt(dmyMatch[3], 10);
      const d = new Date(year, month, day);
      if (!Number.isNaN(d.getTime())) return d;
    }

    const ymdMatch = trimmed.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (ymdMatch) {
      const year = parseInt(ymdMatch[1], 10);
      const month = parseInt(ymdMatch[2], 10) - 1;
      const day = parseInt(ymdMatch[3], 10);
      const d = new Date(year, month, day);
      if (!Number.isNaN(d.getTime())) return d;
    }

    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
}

export function deriveBillingMonth(dateVal) {
  const d = parseFlexibleDate(dateVal, new Date());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function slugCode(str = '', prefix = 'CODE') {
  const cleaned = String(str || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18);
  return cleaned || prefix;
}

// =========================================================================
// 2. ATOMIC SEQUENCE GENERATORS (NO COLLISIONS)
// =========================================================================

async function syncSequenceFloor(seqKey, minSeq, session = null) {
  if (!minSeq || minSeq <= 0) return;
  const opts = session ? { session } : {};
  const existing = await FeeSequence.findOne({ key: seqKey }, null, opts);
  if (!existing) {
    await FeeSequence.findOneAndUpdate(
      { key: seqKey },
      { $max: { seq: minSeq } },
      { upsert: true, new: true, ...opts }
    ).catch(() => null);
  } else if ((existing.seq || 0) < minSeq) {
    await FeeSequence.updateOne({ _id: existing._id, seq: { $lt: minSeq } }, { $set: { seq: minSeq } }, opts).catch(() => null);
  }
}

export async function generateNextInvoiceNo(issueDate = new Date(), customPrefix = null, session = null) {
  const d = parseFlexibleDate(issueDate, new Date());
  const issueYear = d.getFullYear();
  const prefix = String(customPrefix || 'INV').trim().toUpperCase();
  const seqKey = `${prefix}-${issueYear}`;
  const opts = session ? { session } : {};

  // Ensure sequence stays strictly above any legacy INV-YYYY-NNNN invoices
  const regex = new RegExp(`^${prefix}-${issueYear}-(\\d+)$`, 'i');
  const existing = await FeesInvoice.find({ invoiceNo: { $regex: regex } }, null, opts)
    .select('invoiceNo')
    .sort({ invoiceNo: -1 })
    .limit(50)
    .lean();
  let maxLegacy = 0;
  for (const row of existing) {
    const m = String(row.invoiceNo || '').match(regex);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxLegacy) maxLegacy = n;
    }
  }
  await syncSequenceFloor(seqKey, maxLegacy, session);

  const counter = await FeeSequence.findOneAndUpdate(
    { key: seqKey },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, ...opts }
  );

  const seqNum = counter.seq;
  const invoiceNo = `${prefix}-${issueYear}-${String(seqNum).padStart(6, '0')}`;
  return { invoiceNo, issueYear, sequenceNumber: seqNum };
}

export async function generateNextChallanNo(issueDate = new Date(), session = null) {
  const d = parseFlexibleDate(issueDate, new Date());
  const year = d.getFullYear();
  const seqKey = `CHL-${year}`;
  const opts = session ? { session } : {};
  const counter = await FeeSequence.findOneAndUpdate(
    { key: seqKey },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, ...opts }
  );
  return `CHL-${year}-${String(counter.seq).padStart(6, '0')}`;
}

export async function generateNextReceiptNo(paymentDate = new Date(), customPrefix = null, session = null) {
  const d = parseFlexibleDate(paymentDate, new Date());
  const year = d.getFullYear();
  const prefix = String(customPrefix || 'REC').trim().toUpperCase();
  const seqKey = `${prefix}-${year}`;
  const opts = session ? { session } : {};

  const counter = await FeeSequence.findOneAndUpdate(
    { key: seqKey },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, ...opts }
  );
  return `${prefix}-${year}-${String(counter.seq).padStart(6, '0')}`;
}

export async function generateNextSequenceCode(prefix = 'LED', padLen = 6, session = null) {
  const year = new Date().getFullYear();
  const seqKey = `${prefix}-${year}`;
  const opts = session ? { session } : {};
  const counter = await FeeSequence.findOneAndUpdate(
    { key: seqKey },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, ...opts }
  );
  return `${prefix}-${year}-${String(counter.seq).padStart(padLen, '0')}`;
}

// =========================================================================
// 3. ROLE & PERMISSION ENFORCEMENT FOR FEES MODULE
// =========================================================================

export const DEFAULT_FEES_ROLE_PERMISSIONS = {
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

export async function authorizeFeesRequest(req, requiredPerm = 'view', options = {}) {
  const auth = await authenticateRequest(req);
  if (auth.error) return auth;

  const user = auth.user;
  const role = String(user.role || 'Student').trim();

  // Students / Parents can inspect only when caller allows self-read (`allowSelfStudentRead`)
  if ((role === 'Student' || role === 'Parent') && options.allowSelfStudentRead) {
    return { user, isSelfStudentOnly: true, perms: { view: true }, error: null };
  }

  let customMatrix = null;
  try {
    const settingDoc = await Setting.findOne({}).select('feesRolePermissions').lean();
    customMatrix = settingDoc?.feesRolePermissions || null;
  } catch (_) {}

  const roleConfig = {
    ...(DEFAULT_FEES_ROLE_PERMISSIONS[role] || {}),
    ...(customMatrix?.[role] || {})
  };

  if (role === 'Super Admin') {
    return { user, isSelfStudentOnly: false, perms: DEFAULT_FEES_ROLE_PERMISSIONS['Super Admin'], error: null };
  }

  if (!roleConfig || roleConfig[requiredPerm] !== true) {
    return {
      user: null,
      perms: null,
      error: new Response(
        JSON.stringify({
          success: false,
          message: `Access Denied: Role '${role}' lacks '${requiredPerm}' permission in Fees Management.`
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )
    };
  }

  return { user, isSelfStudentOnly: false, perms: roleConfig, error: null };
}

export async function logFinancialAudit({
  action,
  module = 'FEES',
  user = null,
  studentId = null,
  referenceId = '',
  amount = 0,
  paymentMethod = '',
  previousValues = null,
  newValues = null,
  notes = ''
}, session = null) {
  try {
    const payload = {
      action,
      module,
      performedBy: user?._id || null,
      performedByName: user?.fullName || user?.username || 'System',
      performedByRole: user?.role || 'System',
      studentId: studentId || null,
      referenceId: String(referenceId || ''),
      amount: roundMoney(amount),
      paymentMethod: paymentMethod || '',
      previousValues,
      newValues,
      notes: String(notes || '')
    };
    if (session) {
      await FinancialAuditLog.create([payload], { session });
    } else {
      await FinancialAuditLog.create(payload);
    }
  } catch (err) {
    console.warn('[FinancialAuditLog] non-fatal write error:', err.message);
  }
}

// =========================================================================
// 4. SAFE TRANSACTION RUNNER (Atlas Replica Set + Standalone Fallback)
// =========================================================================

export async function runSafeFinancialTransaction(workFn) {
  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await workFn(session);
    });
    return result;
  } catch (err) {
    const msg = String(err?.message || '');
    const isUnsupportedTx =
      err?.code === 20 ||
      msg.includes('Transaction numbers are only allowed on a replica set member') ||
      msg.includes('replica set') ||
      msg.includes('does not support transactions');
    if (isUnsupportedTx) {
      return workFn(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => null);
    }
  }
}

// =========================================================================
// 5. IDEMPOTENT NON-DESTRUCTIVE MASTER SEED & LEGACY DATA RECONCILIATION
// =========================================================================

const STANDARD_FEE_GROUPS = [
  { name: 'General Academic Fees', code: 'GRP-GEN', description: 'Core recurring tuition and academic charges', sortOrder: 1 },
  { name: 'Admission & Registration Fees', code: 'GRP-ADM', description: 'One-time enrollment, registration, and security deposits', sortOrder: 2 },
  { name: 'Monthly Tuition Package', code: 'GRP-MON', description: 'Standard monthly installment tuition fees', sortOrder: 3 },
  { name: 'Laboratory & Practical Fees', code: 'GRP-LAB', description: 'Clinical lab, OT kits, practical, and computer charges', sortOrder: 4 },
  { name: 'Examination & Certification Fees', code: 'GRP-EXM', description: 'Mid-term, final board, and university exam charges', sortOrder: 5 },
  { name: 'Transport & Hostel Fees', code: 'GRP-TRN', description: 'Campus transport van and hostel accommodation charges', sortOrder: 6 },
  { name: 'Arrears & Other Charges', code: 'GRP-OTH', description: 'Previous session carry-forward dues, fines, and miscellaneous heads', sortOrder: 7 }
];

const STANDARD_FEE_TYPES = [
  { name: 'Monthly Tuition Fee', code: 'FT-TUI-M', groupCode: 'GRP-MON', billingFrequency: 'Monthly', isRecurring: true, defaultAmount: 8000, description: 'Recurring monthly academic tuition fee' },
  { name: 'Tuition Fee', code: 'FT-TUI', groupCode: 'GRP-GEN', billingFrequency: 'Semester Wise', isRecurring: true, defaultAmount: 25000, description: 'Program term/semester tuition charge' },
  { name: 'Semester Tuition Fee', code: 'FT-SEM', groupCode: 'GRP-GEN', billingFrequency: 'Semester Wise', isRecurring: true, defaultAmount: 35000, description: 'Semester-wise program tuition fee' },
  { name: 'Annual Tuition Fee', code: 'FT-ANN', groupCode: 'GRP-GEN', billingFrequency: 'Annual', isRecurring: true, defaultAmount: 120000, description: 'Annual tuition fee package' },
  { name: 'Admission Fee', code: 'FT-ADM', groupCode: 'GRP-ADM', billingFrequency: 'One Time', isRecurring: false, defaultAmount: 5000, description: 'One-time admission processing charge' },
  { name: 'Registration Fee', code: 'FT-REG', groupCode: 'GRP-ADM', billingFrequency: 'One Time', isRecurring: false, defaultAmount: 3000, description: 'Board/university enrollment registration fee' },
  { name: 'Security Deposit', code: 'FT-SEC', groupCode: 'GRP-ADM', billingFrequency: 'One Time', isRecurring: false, defaultAmount: 0, description: 'Refundable institutional security deposit' },
  { name: 'Laboratory / Practical Fee', code: 'FT-LAB', groupCode: 'GRP-LAB', billingFrequency: 'Semester Wise', isRecurring: true, defaultAmount: 2000, description: 'Practical lab & clinical training fee' },
  { name: 'Examination Fee', code: 'FT-EXM', groupCode: 'GRP-EXM', billingFrequency: 'Semester Wise', isRecurring: true, defaultAmount: 2000, description: 'Internal and external examination charge' },
  { name: 'Library Fee', code: 'FT-LIB', groupCode: 'GRP-GEN', billingFrequency: 'Semester Wise', isRecurring: true, defaultAmount: 1000, description: 'Library and reference material access fee' },
  { name: 'Sports & Activity Fund', code: 'FT-SPT', groupCode: 'GRP-GEN', billingFrequency: 'Annual', isRecurring: true, defaultAmount: 1000, description: 'Co-curricular and campus sports fund' },
  { name: 'Transport Fee', code: 'FT-TRN', groupCode: 'GRP-TRN', billingFrequency: 'Monthly', isRecurring: true, defaultAmount: 3000, description: 'Monthly campus bus/van transport fee' },
  { name: 'Hostel Fee', code: 'FT-HST', groupCode: 'GRP-TRN', billingFrequency: 'Monthly', isRecurring: true, defaultAmount: 12000, description: 'Monthly hostel boarding & lodging fee' },
  { name: 'Previous Session Arrears', code: 'FT-ARR', groupCode: 'GRP-OTH', billingFrequency: 'One Time', isRecurring: false, defaultAmount: 0, description: 'Carried forward unpaid dues from prior session' },
  { name: 'Late Payment Fine', code: 'FT-FIN', groupCode: 'GRP-OTH', billingFrequency: 'One Time', isRecurring: false, defaultAmount: 0, description: 'Overdue late fee surcharge' },
  { name: 'Other Charges', code: 'FT-OTH', groupCode: 'GRP-OTH', billingFrequency: 'Custom', isRecurring: false, defaultAmount: 0, description: 'Miscellaneous institutional charges' }
];

function inferFeeTypeGroupAndFreq(label = '') {
  const l = String(label || '').toLowerCase();
  if (/admission|registration|security|prospectus/.test(l)) {
    return { groupCode: 'GRP-ADM', billingFrequency: 'One Time', isRecurring: false };
  }
  if (/lab|practical|clinical|computer/.test(l)) {
    return { groupCode: 'GRP-LAB', billingFrequency: 'Semester Wise', isRecurring: true };
  }
  if (/exam|board|test|certif/.test(l)) {
    return { groupCode: 'GRP-EXM', billingFrequency: 'Semester Wise', isRecurring: true };
  }
  if (/transport|bus|hostel|dorm/.test(l)) {
    return { groupCode: 'GRP-TRN', billingFrequency: 'Monthly', isRecurring: true };
  }
  if (/arrear|carry|fine|late|other/.test(l)) {
    return { groupCode: 'GRP-OTH', billingFrequency: 'One Time', isRecurring: false };
  }
  if (/monthly/.test(l)) {
    return { groupCode: 'GRP-MON', billingFrequency: 'Monthly', isRecurring: true };
  }
  return { groupCode: 'GRP-GEN', billingFrequency: 'Semester Wise', isRecurring: true };
}

let bootstrapPromise = null;

export async function ensureFeesSystemBootstrapped({ force = false } = {}) {
  if (bootstrapPromise && !force) return bootstrapPromise;

  bootstrapPromise = (async () => {
    try {
      const settingDoc = await Setting.findOne({}).lean();
      const alreadyDone = Boolean(settingDoc?.feesSystemMigrationV1);

      // Step A: Backfill Fee Groups & Fee Types if empty or first migration run
      const [groupCount, typeCount] = await Promise.all([
        FeesGroup.countDocuments(),
        FeesType.countDocuments()
      ]);

      if (!alreadyDone || groupCount === 0 || typeCount === 0) {
        const groupMap = {};
        for (const grp of STANDARD_FEE_GROUPS) {
          let doc = await FeesGroup.findOne({
            $or: [{ code: grp.code }, { name: { $regex: `^${grp.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }]
          });
          if (!doc) {
            doc = await FeesGroup.create(grp).catch(() => null);
          }
          if (doc) groupMap[grp.code] = doc;
        }

        const existingTypes = await FeesType.find({}).lean();
        const existingNames = new Set(existingTypes.map(t => String(t.name || '').trim().toLowerCase()));
        const existingCodes = new Set(existingTypes.map(t => String(t.code || '').trim().toUpperCase()).filter(Boolean));

        for (const ft of STANDARD_FEE_TYPES) {
          if (existingNames.has(ft.name.toLowerCase()) || existingCodes.has(ft.code)) continue;
          const grp = groupMap[ft.groupCode] || Object.values(groupMap)[0];
          if (!grp) continue;
          await FeesType.create({
            name: ft.name,
            code: ft.code,
            feesGroup: grp._id,
            billingFrequency: ft.billingFrequency,
            isRecurring: ft.isRecurring,
            defaultAmount: ft.defaultAmount,
            isActive: true,
            description: ft.description
          }).catch(() => null);
          existingNames.add(ft.name.toLowerCase());
          existingCodes.add(ft.code);
        }

        // Safely map any legacy invoice feeType & feeItems[].head labels into FeesType without altering invoices
        const legacyInvoices = await FeesInvoice.find({})
          .select('feeType feeItems amount')
          .limit(500)
          .lean();

        let seqIdx = 1;
        for (const inv of legacyInvoices) {
          const candidates = [];
          if (inv.feeType) candidates.push({ name: inv.feeType, amount: Number(inv.amount) || 0 });
          if (Array.isArray(inv.feeItems)) {
            inv.feeItems.forEach(item => {
              if (item?.head) candidates.push({ name: item.head, amount: Number(item.amount) || 0 });
            });
          }

          for (const cand of candidates) {
            const cleanName = String(cand.name || '').trim();
            if (!cleanName || existingNames.has(cleanName.toLowerCase())) continue;
            const inferred = inferFeeTypeGroupAndFreq(cleanName);
            const grp = groupMap[inferred.groupCode] || Object.values(groupMap)[0];
            if (!grp) continue;
            let code = `FT-LEG-${slugCode(cleanName, 'FEE').slice(0, 10)}`;
            while (existingCodes.has(code)) {
              code = `FT-LEG-${seqIdx++}`;
            }
            await FeesType.create({
              name: cleanName,
              code,
              feesGroup: grp._id,
              billingFrequency: inferred.billingFrequency,
              isRecurring: inferred.isRecurring,
              defaultAmount: cand.amount > 0 ? cand.amount : 0,
              isActive: true,
              description: 'Synced safely from historical invoice fee labels'
            }).catch(() => null);
            existingNames.add(cleanName.toLowerCase());
            existingCodes.add(code);
          }
        }
      }

      // Step B: Seed FeeStructure from approved ProgramOfferings if none exist yet
      const fsCount = await FeeStructure.countDocuments();
      if (fsCount === 0) {
        const [offerings, genGroup, feeTypes] = await Promise.all([
          ProgramOffering.find({ isActive: { $ne: false } }).populate('programId').populate('sessionId').lean(),
          FeesGroup.findOne({ code: 'GRP-GEN' }).lean(),
          FeesType.find({}).lean()
        ]);
        const ftByName = new Map(feeTypes.map(t => [String(t.name).toLowerCase(), t]));
        const findFtId = (names = []) => {
          for (const n of names) {
            const match = ftByName.get(n.toLowerCase());
            if (match) return match._id;
          }
          return null;
        };

        for (let idx = 0; idx < offerings.length; idx++) {
          const off = offerings[idx];
          const fp = off.feePlan || {};
          const items = [
            { feeTypeId: findFtId(['Admission Fee']), head: 'Admission Fee', amount: Number(fp.admissionFee) || 0, billingFrequency: 'One Time', isRecurring: false },
            { feeTypeId: findFtId(['Registration Fee']), head: 'Registration Fee', amount: Number(fp.registrationFee) || 0, billingFrequency: 'One Time', isRecurring: false },
            { feeTypeId: findFtId(['Tuition Fee', 'Monthly Tuition Fee']), head: 'Tuition Fee', amount: Number(fp.tuitionFeePerTerm) || 25000, billingFrequency: off.programId?.academicPattern === 'Annual' ? 'Annual' : 'Semester Wise', isRecurring: true },
            { feeTypeId: findFtId(['Laboratory / Practical Fee']), head: 'Laboratory / Practical Fee', amount: Number(fp.labPracticalFee) || 0, billingFrequency: 'Semester Wise', isRecurring: true },
            { feeTypeId: findFtId(['Examination Fee']), head: 'Examination Fee', amount: Number(fp.examFee) || 0, billingFrequency: 'Semester Wise', isRecurring: true },
            { feeTypeId: findFtId(['Library Fee']), head: 'Library Fee', amount: Number(fp.libraryFee) || 0, billingFrequency: 'Semester Wise', isRecurring: true }
          ].filter(i => i.amount > 0);

          const totalAmount = sumMoney(items.map(i => i.amount));
          const recurringTotal = sumMoney(items.filter(i => i.isRecurring).map(i => i.amount));
          const oneTimeTotal = sumMoney(items.filter(i => !i.isRecurring).map(i => i.amount));
          const code = `FS-${slugCode(off.programCode || off.programName, 'PROG')}-${off.sessionYear || new Date().getFullYear()}-${idx + 1}`;

          await FeeStructure.findOneAndUpdate(
            { code },
            {
              $setOnInsert: {
                name: `${off.programName} (${off.sessionName || off.sessionYear || '2026'}) Standard Fee Plan`,
                code,
                programId: off.programId?._id || off.programId || null,
                programName: off.programName,
                offeringId: off._id,
                sessionId: off.sessionId?._id || off.sessionId || null,
                sessionName: off.sessionName || '',
                academicYear: String(off.sessionYear || new Date().getFullYear()),
                semesterOrYear: off.duration || '',
                feeGroupId: genGroup?._id || null,
                items,
                totalAmount,
                recurringTotal,
                oneTimeTotal,
                billingFrequency: off.programId?.academicPattern === 'Annual' ? 'Annual' : 'Semester Wise',
                dueDayOfMonth: 10,
                lateFineConfig: { enabled: false, type: 'Fixed', amount: 0, maxFine: 0, graceDays: 5 },
                description: `Auto-mapped from Program Offering (${off.programName})`,
                isActive: true
              }
            },
            { upsert: true, new: true }
          ).catch(() => null);
        }
      }

      // Step C: Safely reconcile any unlinked historical Approved BankPayments
      // (specifically Alisha's Rs. 10,000 deposit dated 20/10/2026 — NEVER apply to Dec 2026)
      const unlinkedApprovedBps = await BankPayment.find({
        status: 'Approved',
        $or: [{ billingMonth: { $in: [null, ''] } }, { allocationStatus: { $exists: false } }, { allocationStatus: 'Unallocated' }]
      });

      for (const bp of unlinkedApprovedBps) {
        const bpDate = parseFlexibleDate(bp.depositDate || bp.date || bp.createdAt, new Date());
        const bpMonth = `${bpDate.getFullYear()}-${String(bpDate.getMonth() + 1).padStart(2, '0')}`;

        let stuDoc = bp.studentId ? await Student.findById(bp.studentId).select('_id admissionNo firstName lastName').lean() : null;
        if (!stuDoc && bp.admissionNo) {
          stuDoc = await Student.findOne({ admissionNo: bp.admissionNo }).select('_id admissionNo firstName lastName').lean();
        }

        // Only look for invoices in the SAME billing month as the deposit (never Dec 2026!)
        const sameMonthInvoices = stuDoc?.admissionNo
          ? await FeesInvoice.find({
              admissionNo: stuDoc.admissionNo,
              status: { $ne: 'Cancelled' }
            }).lean()
          : [];

        const matchingPeriodBankInv = sameMonthInvoices.find(inv => {
          const invM = inv.billingMonth && /^\d{4}-\d{2}$/.test(inv.billingMonth)
            ? inv.billingMonth
            : deriveBillingMonth(inv.date || inv.createdAt);
          return invM === bpMonth && String(inv.paymentMethod || '').toLowerCase().includes('bank');
        });

        const matchingPeriodUnpaid = sameMonthInvoices.find(inv => {
          const invM = inv.billingMonth && /^\d{4}-\d{2}$/.test(inv.billingMonth)
            ? inv.billingMonth
            : deriveBillingMonth(inv.date || inv.createdAt);
          return invM === bpMonth && Number(inv.balance || 0) > 0;
        });

        const updateFields = {
          billingMonth: bpMonth,
          ...(stuDoc?._id && !bp.studentId ? { studentId: stuDoc._id } : {})
        };

        if (matchingPeriodBankInv && Number(matchingPeriodBankInv.paid || 0) > 0) {
          // Already reflected inside that same-period Bank Transfer invoice; link & prevent double counting
          updateFields.invoiceId = matchingPeriodBankInv._id;
          updateFields.invoiceNo = matchingPeriodBankInv.invoiceNo || matchingPeriodBankInv.challanNo || '';
          updateFields.allocationStatus = 'Historical Reconciled';
          updateFields.allocatedAmount = Number(bp.amount) || 0;
          updateFields.advanceAmount = 0;
          updateFields.alreadyCountedInInvoice = true;
          updateFields.verifiedAt = bp.verifiedAt || bp.updatedAt || bpDate;
          if (!bp.note) {
            updateFields.note = `Reconciled to ${bpMonth} Bank Transfer invoice without modifying Dec 2026 invoices`;
          }
        } else if (!matchingPeriodUnpaid) {
          // Valid unallocated historical deposit — mark explicitly as Advance Credit without touching future invoices
          updateFields.allocationStatus = 'Advance Credit';
          updateFields.allocatedAmount = 0;
          updateFields.advanceAmount = Number(bp.amount) || 0;
          updateFields.alreadyCountedInInvoice = false;
          updateFields.verifiedAt = bp.verifiedAt || bp.updatedAt || bpDate;
        }

        await BankPayment.findByIdAndUpdate(bp._id, { $set: updateFields }).catch(() => null);
      }

      if (!alreadyDone) {
        await Setting.findOneAndUpdate(
          {},
          { $set: { feesSystemMigrationV1: true, feesSystemMigrationAt: new Date() } },
          { upsert: true }
        ).catch(() => null);
      }
    } catch (err) {
      console.error('[ensureFeesSystemBootstrapped] error:', err.message);
    }
  })();

  return bootstrapPromise;
}

// =========================================================================
// 6. AUTHORITATIVE PAYMENT COLLECTION & LEDGER ENGINE
// =========================================================================

export async function recordConfirmedFeePayment({
  studentId = null,
  admissionNo = '',
  studentName = '',
  className = '',
  section = '',
  invoiceId = null,
  allocations = [], // Optional [{ invoiceId, amount }]
  paidAmount,
  discount = 0,
  fine = 0,
  paymentMethod = 'Cash',
  bankName = '',
  bankAccountId = null,
  transactionRef = '',
  chequeNumber = '',
  chequeDate = null,
  clearanceStatus = 'Cleared',
  proofAttachment = '',
  paymentDate = new Date(),
  remarks = '',
  allowAdvanceCredit = false,
  bankPaymentId = null,
  collectedByUser = null
}) {
  const paidNum = roundMoney(paidAmount);
  if (paidNum <= 0) {
    throw new Error('Payment amount must be greater than 0.');
  }

  const cleanRef = String(transactionRef || '').trim();
  const isCash = String(paymentMethod || 'Cash').trim().toLowerCase() === 'cash';

  // Duplicate non-cash reference guard
  if (!isCash && cleanRef && !bankPaymentId) {
    const dupPayment = await FeePayment.findOne({
      transactionRef: cleanRef,
      verificationStatus: { $ne: 'Reversed' }
    }).lean();
    if (dupPayment) {
      throw new Error(`Duplicate transaction reference "${cleanRef}" already recorded on receipt ${dupPayment.receiptNo || dupPayment._id}.`);
    }
  }

  // Resolve student safely
  let studentDoc = null;
  if (studentId && mongoose.Types.ObjectId.isValid(String(studentId))) {
    studentDoc = await Student.findById(studentId).lean();
  }
  if (!studentDoc && admissionNo) {
    studentDoc = await Student.findOne({ admissionNo: String(admissionNo).trim() }).lean();
  }

  const resolvedAdm = studentDoc?.admissionNo || String(admissionNo || '').trim();
  const resolvedName =
    studentDoc
      ? (`${studentDoc.firstName || ''} ${studentDoc.lastName || ''}`.trim() || studentDoc.studentName || studentName || 'Student')
      : (studentName || 'Student');
  const resolvedProgram = studentDoc?.programName || studentDoc?.className || className || '';
  const resolvedSession = studentDoc?.sessionName || studentDoc?.academicYear || '';

  return runSafeFinancialTransaction(async (session) => {
    const txOpts = session ? { session } : {};
    const createOpts = session ? { session, ordered: true } : {};
    const settingDoc = await Setting.findOne({}).select('schoolName feeInvoiceSettings feeSettings').lean();
    const receiptPrefix = settingDoc?.feeInvoiceSettings?.receiptPrefix || settingDoc?.feeSettings?.receiptPrefix || 'REC';
    const instituteName = settingDoc?.schoolName || 'Pak Royal College';

    const pDate = parseFlexibleDate(paymentDate, new Date());
    const receiptNo = await generateNextReceiptNo(pDate, receiptPrefix, session);

    // Resolve target invoice(s) & compute explicit allocations
    const requestedAllocations = [];
    if (Array.isArray(allocations) && allocations.length > 0) {
      for (const a of allocations) {
        if (a?.invoiceId && Number(a.amount) > 0) {
          requestedAllocations.push({ invoiceId: a.invoiceId, amount: roundMoney(a.amount) });
        }
      }
    } else if (invoiceId) {
      requestedAllocations.push({ invoiceId, amount: paidNum });
    }

    const appliedAllocations = [];
    let remainingToAllocateP = toPaisa(paidNum);
    let lastInvoiceDoc = null;

    for (const allocReq of requestedAllocations) {
      if (remainingToAllocateP <= 0) break;
      const invDoc = await FeesInvoice.findById(allocReq.invoiceId, null, txOpts);
      if (!invDoc) {
        throw new Error(`Target invoice (${allocReq.invoiceId}) not found.`);
      }
      if (invDoc.status === 'Cancelled') {
        throw new Error(`Cannot record payment against cancelled invoice ${invDoc.invoiceNo || invDoc._id}.`);
      }

      // Optionally apply additional authorized fine/discount BEFORE calculating due
      const addDiscP = requestedAllocations.length === 1 ? Math.max(0, toPaisa(discount)) : 0;
      const addFineP = requestedAllocations.length === 1 ? Math.max(0, toPaisa(fine)) : 0;

      const currentTotals = computeInvoiceTotals({
        subtotal: invDoc.subtotal || invDoc.amount,
        approvedDiscount: fromPaisa(toPaisa(invDoc.approvedDiscount ?? invDoc.waiver ?? 0) + addDiscP),
        applicableFine: fromPaisa(toPaisa(invDoc.applicableFine ?? invDoc.fine ?? 0) + addFineP),
        allocatedPaid: invDoc.allocatedPaid ?? invDoc.paid ?? 0,
        creditApplied: invDoc.creditApplied || 0,
        dueDate: invDoc.dueDate,
        status: invDoc.status
      });

      const invDueP = toPaisa(currentTotals.outstandingBalance);
      if (invDueP <= 0) continue;

      const reqP = Math.min(toPaisa(allocReq.amount), remainingToAllocateP);
      const allocP = Math.min(reqP, invDueP);

      if (allocP > 0) {
        const newPaid = fromPaisa(toPaisa(invDoc.allocatedPaid ?? invDoc.paid ?? 0) + allocP);
        const updatedTotals = computeInvoiceTotals({
          subtotal: currentTotals.subtotal,
          approvedDiscount: currentTotals.approvedDiscount,
          applicableFine: currentTotals.applicableFine,
          allocatedPaid: newPaid,
          creditApplied: invDoc.creditApplied || 0,
          dueDate: invDoc.dueDate,
          status: invDoc.status
        });

        invDoc.subtotal = updatedTotals.subtotal;
        invDoc.amount = updatedTotals.amount;
        invDoc.approvedDiscount = updatedTotals.approvedDiscount;
        invDoc.waiver = updatedTotals.waiver;
        invDoc.applicableFine = updatedTotals.applicableFine;
        invDoc.fine = updatedTotals.fine;
        invDoc.netPayable = updatedTotals.netPayable;
        invDoc.paid = updatedTotals.paid;
        invDoc.allocatedPaid = updatedTotals.allocatedPaid;
        invDoc.balance = updatedTotals.balance;
        invDoc.outstandingBalance = updatedTotals.outstandingBalance;
        invDoc.status = updatedTotals.status;
        invDoc.verificationStatus = 'Confirmed';
        invDoc.paymentMethod = paymentMethod;
        invDoc.isLocked = true;
        invDoc.note = `${invDoc.note ? invDoc.note + ' | ' : ''}Receipt ${receiptNo}: Rs. ${fromPaisa(allocP).toLocaleString()} (${paymentMethod})`;

        if (addDiscP > 0) {
          invDoc.adjustmentHistory = invDoc.adjustmentHistory || [];
          invDoc.adjustmentHistory.push({
            type: 'DISCOUNT',
            amount: fromPaisa(addDiscP),
            reason: remarks || 'Collection-time approved concession',
            performedBy: collectedByUser?._id || null,
            performedByName: collectedByUser?.fullName || 'Accountant',
            date: pDate
          });
        }
        if (addFineP > 0) {
          invDoc.adjustmentHistory = invDoc.adjustmentHistory || [];
          invDoc.adjustmentHistory.push({
            type: 'FINE',
            amount: fromPaisa(addFineP),
            reason: remarks || 'Collection-time late surcharge',
            performedBy: collectedByUser?._id || null,
            performedByName: collectedByUser?.fullName || 'Accountant',
            date: pDate
          });
        }

        await invDoc.save(txOpts);
        lastInvoiceDoc = invDoc;

        appliedAllocations.push({
          invoiceId: invDoc._id,
          invoiceNo: invDoc.invoiceNo || invDoc.challanNo || String(invDoc._id).slice(-6),
          billingMonth: invDoc.billingMonth || deriveBillingMonth(invDoc.date || pDate),
          allocatedAmount: fromPaisa(allocP),
          remainingAfter: updatedTotals.outstandingBalance,
          feeItems: invDoc.feeItems || [{ head: invDoc.feeType || 'Tuition Fee', amount: invDoc.amount }]
        });

        remainingToAllocateP -= allocP;
      }
    }

    const allocatedTotalP = toPaisa(paidNum) - remainingToAllocateP;
    if (remainingToAllocateP > 0 && !allowAdvanceCredit && requestedAllocations.length > 0) {
      throw new Error(
        `Payment amount (Rs. ${paidNum.toLocaleString()}) exceeds total selected invoice outstanding balance (Rs. ${fromPaisa(allocatedTotalP).toLocaleString()}). Enable Advance Credit to store excess.`
      );
    }

    const allocatedTotal = fromPaisa(allocatedTotalP);
    const unallocatedCredit = fromPaisa(remainingToAllocateP);
    const primaryAlloc = appliedAllocations[0] || null;

    // Create FeePayment
    const [feePayment] = await FeePayment.create([{
      receiptNo,
      student: studentDoc?._id || null,
      studentName: resolvedName,
      admissionNo: resolvedAdm,
      invoiceId: primaryAlloc?.invoiceId || null,
      invoiceNo: primaryAlloc?.invoiceNo || '',
      billingMonth: primaryAlloc?.billingMonth || deriveBillingMonth(pDate),
      allocations: appliedAllocations.map(a => ({
        invoiceId: a.invoiceId,
        invoiceNo: a.invoiceNo,
        billingMonth: a.billingMonth,
        allocatedAmount: a.allocatedAmount
      })),
      allocatedAmount: allocatedTotal,
      unallocatedCreditAmount: unallocatedCredit,
      amount: allocatedTotal > 0 ? allocatedTotal : paidNum,
      fine: roundMoney(fine),
      discount: roundMoney(discount),
      netAmount: paidNum,
      paymentMethod,
      bankName: bankName || '',
      bankAccountId: bankAccountId && mongoose.Types.ObjectId.isValid(String(bankAccountId)) ? bankAccountId : null,
      transactionRef: cleanRef,
      chequeNumber: chequeNumber || '',
      chequeDate: chequeDate ? parseFlexibleDate(chequeDate) : null,
      clearanceStatus: paymentMethod === 'Cheque' ? (clearanceStatus || 'Pending') : 'Cleared',
      proofAttachment: proofAttachment || '',
      verificationStatus: 'Confirmed',
      bankPaymentId: bankPaymentId || null,
      date: pDate,
      note: remarks || `Fee receipt ${receiptNo}`,
      collectedBy: collectedByUser?._id || null,
      collectedByName: collectedByUser?.fullName || collectedByUser?.username || 'Cashier',
      collectedByRole: collectedByUser?.role || 'Accountant'
    }], txOpts);

    // Create PaymentAllocation documents
    if (appliedAllocations.length > 0) {
      await PaymentAllocation.create(
        appliedAllocations.map(a => ({
          paymentId: feePayment._id,
          receiptNo,
          invoiceId: a.invoiceId,
          invoiceNo: a.invoiceNo,
          studentId: studentDoc?._id || null,
          admissionNo: resolvedAdm,
          billingMonth: a.billingMonth,
          allocatedAmount: a.allocatedAmount,
          creditAppliedAmount: 0,
          status: 'Active',
          allocatedBy: collectedByUser?._id || null,
          allocatedAt: pDate
        })),
        createOpts
      );
    }

    // Generate Official Receipt
    const [receiptDoc] = await PaymentReceipt.create([{
      receiptNo,
      paymentId: feePayment._id,
      studentId: studentDoc?._id || null,
      admissionNo: resolvedAdm,
      studentName: resolvedName,
      fatherName: studentDoc?.fatherName || '',
      programName: resolvedProgram,
      sessionName: resolvedSession,
      invoiceId: primaryAlloc?.invoiceId || null,
      invoiceNo: appliedAllocations.map(a => a.invoiceNo).filter(Boolean).join(', '),
      feeDetails: lastInvoiceDoc?.feeItems?.length
        ? lastInvoiceDoc.feeItems.map(i => ({ head: i.head, amount: Number(i.amount) || 0 }))
        : [{ head: unallocatedCredit > 0 && allocatedTotal === 0 ? 'Student Advance Credit' : 'Fee Payment', amount: paidNum }],
      receivedAmount: paidNum,
      paymentMethod,
      transactionRef: cleanRef,
      paymentDate: pDate,
      remainingInvoiceBalance: lastInvoiceDoc ? lastInvoiceDoc.balance : 0,
      receivedBy: collectedByUser?.fullName || collectedByUser?.username || 'Cashier',
      receivedByRole: collectedByUser?.role || 'Accountant',
      instituteName,
      status: 'Issued'
    }], txOpts);

    // Append StudentFeeLedger entries (PAYMENT & optional CREDIT_ADVANCE)
    const ledgerEntries = [];
    if (allocatedTotal > 0) {
      const ledNo = await generateNextSequenceCode('LED', 6, session);
      ledgerEntries.push({
        entryNo: ledNo,
        studentId: studentDoc?._id || null,
        admissionNo: resolvedAdm || resolvedName,
        studentName: resolvedName,
        sessionName: resolvedSession,
        academicYear: studentDoc?.academicYear || String(pDate.getFullYear()),
        entryDate: pDate,
        entryType: 'PAYMENT',
        debit: 0,
        credit: allocatedTotal,
        runningBalance: 0, // Recomputed dynamically across ledger timeline
        description: `Payment Received (${paymentMethod}${cleanRef ? ` • Ref: ${cleanRef}` : ''}) against ${appliedAllocations.map(a => a.invoiceNo).join(', ') || 'Fee Account'}`,
        relatedInvoiceId: primaryAlloc?.invoiceId || null,
        relatedInvoiceNo: primaryAlloc?.invoiceNo || '',
        relatedPaymentId: feePayment._id,
        receiptNo,
        performedBy: collectedByUser?._id || null,
        performedByName: collectedByUser?.fullName || 'Cashier',
        sourceKey: `PAY::${feePayment._id}`
      });
    }
    if (unallocatedCredit > 0) {
      const ledNoCred = await generateNextSequenceCode('LED', 6, session);
      ledgerEntries.push({
        entryNo: ledNoCred,
        studentId: studentDoc?._id || null,
        admissionNo: resolvedAdm || resolvedName,
        studentName: resolvedName,
        sessionName: resolvedSession,
        academicYear: studentDoc?.academicYear || String(pDate.getFullYear()),
        entryDate: pDate,
        entryType: 'CREDIT_ADVANCE',
        debit: 0,
        credit: unallocatedCredit,
        runningBalance: 0,
        description: `Advance Credit Balance recorded (${paymentMethod}${cleanRef ? ` • Ref: ${cleanRef}` : ''})`,
        relatedPaymentId: feePayment._id,
        receiptNo,
        performedBy: collectedByUser?._id || null,
        performedByName: collectedByUser?.fullName || 'Cashier',
        sourceKey: `ADV::${feePayment._id}`
      });
    }
    if (ledgerEntries.length > 0) {
      await StudentFeeLedger.create(ledgerEntries, createOpts);
    }

    // Sync Income entry into Accounts module cleanly (only 1 Income record per confirmed payment!)
    let incomeDoc = null;
    try {
      const validMethods = ['Cash', 'Bank Deposit', 'Bank Transfer', 'Cheque', 'JazzCash', 'Easypaisa', 'EasyPaisa', 'Online Payment', 'Other'];
      const mappedMethod = validMethods.includes(paymentMethod) ? paymentMethod : 'Other';
      let targetBank = null;
      if (bankAccountId && mongoose.Types.ObjectId.isValid(String(bankAccountId))) {
        targetBank = await BankAccount.findById(bankAccountId, null, txOpts);
      } else if (bankName) {
        targetBank = await BankAccount.findOne({ bankName: { $regex: bankName.trim().slice(0, 16), $options: 'i' } }, null, txOpts);
      }

      const [createdInc] = await Income.create([{
        receiptNo,
        title: `Student Fee — ${resolvedName} (${resolvedAdm || 'N/A'})`,
        amount: paidNum,
        categoryName: 'Student Tuition & Academic Fees',
        bankAccountId: targetBank?._id || null,
        bankAccountName: targetBank?.bankName || bankName || (isCash ? 'Campus Cash Counter' : 'College Bank Account'),
        date: pDate,
        paymentMethod: mappedMethod,
        referenceNo: cleanRef || receiptNo,
        payerName: resolvedName,
        payerContact: studentDoc?.phone || '',
        description: `Official Fee Receipt ${receiptNo} (${appliedAllocations.map(a => a.invoiceNo).join(', ') || 'Fee Account'})`,
        status: 'Received',
        createdBy: collectedByUser?._id || null,
        createdByName: collectedByUser?.fullName || 'Accounts Officer'
      }], txOpts);
      incomeDoc = createdInc;

      if (targetBank) {
        targetBank.currentBalance = fromPaisa(toPaisa(targetBank.currentBalance || 0) + toPaisa(paidNum));
        await targetBank.save(txOpts);
      }

      feePayment.incomeId = incomeDoc._id;
      await feePayment.save(txOpts);
    } catch (incErr) {
      console.warn('[Income sync non-fatal]:', incErr.message);
    }

    await logFinancialAudit({
      action: 'FEE_COLLECTION',
      module: 'FEES',
      user: collectedByUser,
      studentId: studentDoc?._id || null,
      referenceId: receiptNo,
      amount: paidNum,
      paymentMethod,
      newValues: {
        receiptNo,
        paymentId: feePayment._id,
        allocations: appliedAllocations,
        unallocatedCredit
      },
      notes: `Collected Rs. ${paidNum.toLocaleString()} for ${resolvedName} (${resolvedAdm}). Receipt: ${receiptNo}`
    }, session);

    return {
      feePayment,
      receipt: receiptDoc,
      allocations: appliedAllocations,
      unallocatedCredit,
      updatedInvoice: lastInvoiceDoc
    };
  });
}

// =========================================================================
// 7. STUDENT FINANCIAL LEDGER & SUMMARY RECONCILIATION
// =========================================================================

export async function getStudentFinancialSummaryAndLedger(studentIdentifier) {
  await ensureFeesSystemBootstrapped();

  let student = null;
  const idStr = String(studentIdentifier || '').trim();
  if (mongoose.Types.ObjectId.isValid(idStr)) {
    student = await Student.findById(idStr).select('-studentPhoto -photo -document1 -document2 -cnicFront -cnicBack').lean();
  }
  if (!student && idStr) {
    student = await Student.findOne({ admissionNo: idStr }).select('-studentPhoto -photo -document1 -document2 -cnicFront -cnicBack').lean();
  }

  const adm = student?.admissionNo || idStr;
  const stuMatch = [];
  if (student?._id) stuMatch.push({ studentId: student._id }, { studentId: String(student._id) });
  if (adm) stuMatch.push({ admissionNo: adm });
  if (stuMatch.length === 0) {
    return { student: null, summary: {}, ledger: [], invoices: [], payments: [], receipts: [], assignments: [], discounts: [], carryForwards: [] };
  }

  const paymentStuMatch = [];
  if (student?._id) paymentStuMatch.push({ student: student._id });
  if (adm) paymentStuMatch.push({ admissionNo: adm });

  const [invoicesRaw, payments, receipts, assignments, discounts, bankPayments, manualLedgerEntries, carryBatches] = await Promise.all([
    FeesInvoice.find({ $or: stuMatch }).sort({ date: 1, createdAt: 1 }).lean(),
    FeePayment.find({ $or: paymentStuMatch }).sort({ date: 1, createdAt: 1 }).lean(),
    PaymentReceipt.find({ $or: stuMatch }).sort({ paymentDate: -1, createdAt: -1 }).lean(),
    StudentFeeAssignment.find({ $or: stuMatch }).sort({ effectiveStartDate: -1, createdAt: -1 }).lean(),
    FeeDiscount.find({ $or: stuMatch }).sort({ createdAt: -1 }).lean(),
    BankPayment.find({ $or: stuMatch }).sort({ date: -1, createdAt: -1 }).lean(),
    StudentFeeLedger.find({ $or: stuMatch }).sort({ entryDate: 1, createdAt: 1 }).lean(),
    FeeCarryForwardBatch.find({ 'entries.admissionNo': adm }).sort({ createdAt: -1 }).lean()
  ]);

  const invoices = invoicesRaw.map(inv => ({
    ...inv,
    ...computeInvoiceTotals(inv)
  }));

  // Build authoritative chronological ledger combining explicit StudentFeeLedger + any legacy invoices/payments not yet in StudentFeeLedger
  const existingSourceKeys = new Set(manualLedgerEntries.map(e => e.sourceKey).filter(Boolean));
  const timeline = [...manualLedgerEntries];

  for (const inv of invoices) {
    if (inv.status === 'Cancelled' || inv.status === 'Draft') continue;
    const invKey = `INV::${inv._id}`;
    if (!existingSourceKeys.has(invKey)) {
      const d = parseFlexibleDate(inv.issueDate || inv.date || inv.createdAt);
      timeline.push({
        _id: `syn-inv-${inv._id}`,
        entryNo: inv.invoiceNo || inv.challanNo || `INV-${String(inv._id).slice(-6)}`,
        entryDate: d,
        entryType: inv.isCarryForward ? 'CARRY_FORWARD_IN' : 'INVOICE',
        debit: inv.subtotal,
        credit: 0,
        description: `${inv.isCarryForward ? 'Carried Forward Arrears' : (inv.feeType || 'Fee Invoice')} (${inv.billingMonth || deriveBillingMonth(d)})`,
        relatedInvoiceId: inv._id,
        relatedInvoiceNo: inv.invoiceNo || inv.challanNo || '',
        performedByName: inv.createdByName || 'Billing System',
        sourceKey: invKey
      });

      if (inv.approvedDiscount > 0) {
        const discKey = `INV-DISC::${inv._id}`;
        if (!existingSourceKeys.has(discKey)) {
          timeline.push({
            _id: `syn-disc-${inv._id}`,
            entryNo: `${inv.invoiceNo || String(inv._id).slice(-6)}-DSC`,
            entryDate: d,
            entryType: 'DISCOUNT',
            debit: 0,
            credit: inv.approvedDiscount,
            description: inv.discountReason || `Approved Concession / Discount on ${inv.invoiceNo || inv.challanNo || 'Invoice'}`,
            relatedInvoiceId: inv._id,
            relatedInvoiceNo: inv.invoiceNo || '',
            performedByName: 'Authorized Approver',
            sourceKey: discKey
          });
        }
      }

      if (inv.applicableFine > 0) {
        const fineKey = `INV-FINE::${inv._id}`;
        if (!existingSourceKeys.has(fineKey)) {
          timeline.push({
            _id: `syn-fine-${inv._id}`,
            entryNo: `${inv.invoiceNo || String(inv._id).slice(-6)}-FIN`,
            entryDate: d,
            entryType: 'FINE',
            debit: inv.applicableFine,
            credit: 0,
            description: inv.fineReason || `Late Fine / Surcharge on ${inv.invoiceNo || inv.challanNo || 'Invoice'}`,
            relatedInvoiceId: inv._id,
            relatedInvoiceNo: inv.invoiceNo || '',
            performedByName: 'Billing System',
            sourceKey: fineKey
          });
        }
      }
    }

    // Reconcile any historical payment on FeesInvoice not yet represented in FeePayment / StudentFeeLedger
    const linkedPaymentsSum = sumMoney(
      payments
        .filter(p => !p.isReversed && p.verificationStatus === 'Confirmed')
        .flatMap(p => {
          if (Array.isArray(p.allocations) && p.allocations.length > 0) {
            return p.allocations
              .filter(a => String(a.invoiceId) === String(inv._id))
              .map(a => a.allocatedAmount || 0);
          }
          return String(p.invoiceId || '') === String(inv._id) ? [p.netAmount || p.amount || 0] : [];
        })
    );
    const ledgerPaidSum = sumMoney(
      manualLedgerEntries
        .filter(e => String(e.relatedInvoiceId || '') === String(inv._id) && e.entryType === 'PAYMENT')
        .map(e => e.credit || 0)
    );
    const trackedPaid = Math.max(linkedPaymentsSum, ledgerPaidSum);
    const legacyPaidDiff = fromPaisa(Math.max(0, toPaisa(inv.paid || 0) - toPaisa(trackedPaid)));

    if (legacyPaidDiff > 0) {
      const pKey = `LEG-PAY::${inv._id}`;
      if (!existingSourceKeys.has(pKey)) {
        const pd = parseFlexibleDate(inv.date || inv.updatedAt || inv.createdAt);
        timeline.push({
          _id: `syn-pay-${inv._id}`,
          entryNo: `LEG-${inv.challanNo || String(inv._id).slice(-6)}`,
          entryDate: pd,
          entryType: 'PAYMENT',
          debit: 0,
          credit: legacyPaidDiff,
          description: `Historical Payment (${inv.paymentMethod || 'Cash'}) for ${inv.invoiceNo || inv.challanNo || inv.billingMonth || 'Invoice'}`,
          relatedInvoiceId: inv._id,
          relatedInvoiceNo: inv.invoiceNo || inv.challanNo || '',
          performedByName: 'Legacy Counter',
          sourceKey: pKey
        });
      }
    }
  }

  // Also include any confirmed FeePayment rows not yet present in StudentFeeLedger (e.g. unallocated advance payments)
  for (const pay of payments) {
    if (pay.isReversed || pay.verificationStatus !== 'Confirmed') continue;
    const payKey = `PAY::${pay._id}`;
    const advKey = `ADV::${pay._id}`;
    const effectiveAlloc = Number(pay.allocatedAmount || 0);
    if (!existingSourceKeys.has(payKey) && (!existingSourceKeys.has(advKey) || effectiveAlloc > 0) && (effectiveAlloc || (!pay.unallocatedCreditAmount ? pay.netAmount : 0) || 0) > 0) {
      timeline.push({
        _id: `syn-fp-${pay._id}`,
        entryNo: pay.receiptNo || `FP-${String(pay._id).slice(-6)}`,
        entryDate: parseFlexibleDate(pay.date || pay.createdAt),
        entryType: 'PAYMENT',
        debit: 0,
        credit: pay.allocatedAmount || pay.netAmount || 0,
        description: `Payment Received (${pay.paymentMethod || 'Cash'}${pay.transactionRef ? ` • Ref: ${pay.transactionRef}` : ''})`,
        relatedInvoiceId: pay.invoiceId || null,
        relatedInvoiceNo: pay.invoiceNo || '',
        relatedPaymentId: pay._id,
        receiptNo: pay.receiptNo || '',
        performedByName: pay.collectedByName || 'Cashier',
        sourceKey: payKey
      });
    }
  }

  // Sort chronologically and compute running balance
  timeline.sort((a, b) => new Date(a.entryDate).getTime() - new Date(b.entryDate).getTime());
  let runningP = 0;
  const ledger = timeline.map(entry => {
    runningP += toPaisa(entry.debit || 0) - toPaisa(entry.credit || 0);
    return {
      ...entry,
      debit: roundMoney(entry.debit || 0),
      credit: roundMoney(entry.credit || 0),
      runningBalance: fromPaisa(runningP)
    };
  });

  const activeInvoices = invoices.filter(i => i.status !== 'Cancelled' && i.status !== 'Draft');
  const totalAssignedFees = sumMoney(assignments.filter(a => a.status === 'Active').map(a => a.netPayablePerCycle));
  const totalInvoicedSubtotal = sumMoney(activeInvoices.map(i => i.subtotal));
  const totalDiscounts = sumMoney(activeInvoices.map(i => i.approvedDiscount));
  const totalFines = sumMoney(activeInvoices.map(i => i.applicableFine));
  const totalNetPayable = sumMoney(activeInvoices.map(i => i.netPayable));
  const totalPaid = sumMoney(activeInvoices.map(i => i.paid));
  const totalOutstanding = sumMoney(activeInvoices.map(i => i.balance));
  const carryForwardTotal = sumMoney(activeInvoices.filter(i => i.isCarryForward).map(i => i.balance));

  const unallocatedAdvanceCredits = sumMoney([
    ...payments.filter(p => !p.isReversed && p.verificationStatus === 'Confirmed').map(p => p.unallocatedCreditAmount || 0),
    ...bankPayments.filter(bp => bp.status === 'Approved' && bp.allocationStatus === 'Advance Credit' && !bp.alreadyCountedInInvoice).map(bp => bp.advanceAmount || bp.amount || 0)
  ]);

  const overpaidInvoiceCredits = sumMoney(activeInvoices.map(i => Math.max(0, roundMoney((i.paid || 0) - (i.netPayable || 0)))));
  const availableAdvanceCredit = sumMoney([unallocatedAdvanceCredits, overpaidInvoiceCredits]);

  return {
    student,
    summary: {
      totalAssignedFees,
      totalInvoicedSubtotal,
      totalDiscounts,
      totalFines,
      totalNetPayable,
      totalPaid,
      totalOutstanding,
      carryForwardTotal: carryForwardTotal || roundMoney(student?.carryForwardAmount || 0),
      availableAdvanceCredit,
      closingLedgerBalance: fromPaisa(runningP)
    },
    ledger,
    invoices,
    payments,
    receipts,
    assignments,
    discounts,
    bankPayments,
    carryForwards: carryBatches
  };
}
