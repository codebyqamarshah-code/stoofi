import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  Student,
  FeesInvoice,
  FeePayment,
  PaymentReceipt,
  StudentFeeAssignment,
  BankAccount
} from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  deriveBillingMonth,
  ensureFeesSystemBootstrapped,
  getStudentFinancialSummaryAndLedger,
  parseFlexibleDate,
  recordConfirmedFeePayment,
  roundMoney,
  sumMoney
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view', { allowSelfStudentRead: true });
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const ledgerMode = searchParams.get('ledger') === '1' || searchParams.get('ledger') === 'true';
    const targetStudentId = searchParams.get('studentId') || '';
    const targetAdm = searchParams.get('admissionNo') || '';

    // Detailed student ledger & open-invoices drawer mode
    if (ledgerMode && (targetStudentId || targetAdm)) {
      if (auth.isSelfStudentOnly) {
        const ownOr = [];
        if (auth.user.referenceId) ownOr.push({ _id: auth.user.referenceId });
        if (auth.user._id) ownOr.push({ user: auth.user._id });
        if (auth.user.admissionNo) ownOr.push({ admissionNo: auth.user.admissionNo });
        const own = ownOr.length > 0
          ? await Student.findOne({ $or: ownOr }).select('_id admissionNo').lean().catch(() => null)
          : null;
        const matchesSelf =
          (own?._id && String(own._id) === String(targetStudentId)) ||
          (own?.admissionNo && (own.admissionNo === targetAdm || own.admissionNo === targetStudentId));
        if (!matchesSelf) {
          return NextResponse.json({ success: false, message: 'Access denied' }, { status: 403 });
        }
      }
      const result = await getStudentFinancialSummaryAndLedger(targetStudentId || targetAdm);
      return NextResponse.json({ success: true, data: result });
    }

    if (auth.isSelfStudentOnly) {
      const ownOr = [];
      if (auth.user.referenceId) ownOr.push({ _id: auth.user.referenceId });
      if (auth.user._id) ownOr.push({ user: auth.user._id });
      if (auth.user.admissionNo) ownOr.push({ admissionNo: auth.user.admissionNo });
      const own = ownOr.length > 0
        ? await Student.findOne({ $or: ownOr }).select('_id admissionNo').lean().catch(() => null)
        : null;
      const ownIdentifier = own?._id || own?.admissionNo || auth.user.referenceId || auth.user.admissionNo;
      if (!ownIdentifier) {
        return NextResponse.json({ success: true, data: { summary: {}, invoices: [], receipts: [], ledger: [], bankAccounts: [] } });
      }
      const ownLedger = await getStudentFinancialSummaryAndLedger(ownIdentifier);
      return NextResponse.json({ success: true, data: ownLedger });
    }

    const billingMonth = searchParams.get('billingMonth') || 'ALL';
    const sessionName = searchParams.get('sessionName') || 'ALL';
    const programName = searchParams.get('programName') || 'ALL';
    const semesterLabel = searchParams.get('semesterLabel') || 'ALL';
    const className = searchParams.get('className') || searchParams.get('class') || 'ALL';
    const section = searchParams.get('section') || 'ALL';
    const statusFilter = searchParams.get('status') || 'ALL';
    const paymentMethod = searchParams.get('paymentMethod') || 'ALL';
    const dateFrom = searchParams.get('dateFrom') || '';
    const dateTo = searchParams.get('dateTo') || '';
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const studentQuery = { status: { $nin: ['Disabled'] } };
    if (className && className !== 'ALL') {
      studentQuery.className = { $regex: `^${className.trim()}$`, $options: 'i' };
    }
    if (programName && programName !== 'ALL') {
      studentQuery.$or = [
        { programName: { $regex: `^${programName.trim()}$`, $options: 'i' } },
        { className: { $regex: `^${programName.trim()}$`, $options: 'i' } }
      ];
    }
    if (section && section !== 'ALL') {
      studentQuery.section = { $regex: `^${section.trim()}$`, $options: 'i' };
    }
    if (sessionName && sessionName !== 'ALL') {
      studentQuery.$and = studentQuery.$and || [];
      studentQuery.$and.push({
        $or: [
          { sessionName: { $regex: sessionName.trim(), $options: 'i' } },
          { academicYear: { $regex: sessionName.trim(), $options: 'i' } }
        ]
      });
    }

    const [students, allActiveInvoices, confirmedPayments, issuedReceipts, activeAssignments, bankAccounts] = await Promise.all([
      Student.find(studentQuery)
        .select('firstName lastName fullName studentName fatherName admissionNo rollNo className programName section sessionName academicYear feeNetPayable feeTuition feeCriteria phone')
        .sort({ admissionNo: 1 })
        .lean(),
      FeesInvoice.find({ status: { $nin: ['Cancelled', 'Draft'] } })
        .sort({ billingMonth: 1, issueDate: 1, createdAt: 1 })
        .lean(),
      FeePayment.find({ verificationStatus: 'Confirmed', isReversed: { $ne: true } })
        .sort({ date: -1, createdAt: -1 })
        .lean(),
      PaymentReceipt.find({ status: 'Issued' })
        .sort({ paymentDate: -1, createdAt: -1 })
        .lean(),
      StudentFeeAssignment.find({ status: 'Active' })
        .select('studentId admissionNo feeStructureName netPayablePerCycle billingFrequency semesterLabel')
        .lean(),
      BankAccount.find({}).select('bankName accountTitle accountNo currentBalance').lean()
    ]);

    // Index invoices, payments, receipts, assignments by studentId & admissionNo
    const invoicesByStu = new Map();
    const pushMap = (map, key, val) => {
      if (!key) return;
      const arr = map.get(key) || [];
      arr.push(val);
      map.set(key, arr);
    };

    for (const invRaw of allActiveInvoices) {
      const inv = { ...invRaw, ...computeInvoiceTotals(invRaw) };
      if (!inv.billingMonth) {
        inv.billingMonth = deriveBillingMonth(inv.issueDate || inv.date || inv.createdAt);
      }
      if (inv.studentId) pushMap(invoicesByStu, `ID:${String(inv.studentId)}`, inv);
      if (inv.admissionNo) pushMap(invoicesByStu, `ADM:${String(inv.admissionNo).trim()}`, inv);
    }

    const paymentsByStu = new Map();
    for (const p of confirmedPayments) {
      if (p.student) pushMap(paymentsByStu, `ID:${String(p.student)}`, p);
      if (p.admissionNo) pushMap(paymentsByStu, `ADM:${String(p.admissionNo).trim()}`, p);
    }

    const receiptsByStu = new Map();
    for (const r of issuedReceipts) {
      if (r.studentId) pushMap(receiptsByStu, `ID:${String(r.studentId)}`, r);
      if (r.admissionNo) pushMap(receiptsByStu, `ADM:${String(r.admissionNo).trim()}`, r);
    }

    const assignmentByStu = new Map();
    for (const a of activeAssignments) {
      if (a.studentId) assignmentByStu.set(`ID:${String(a.studentId)}`, a);
      if (a.admissionNo) assignmentByStu.set(`ADM:${String(a.admissionNo).trim()}`, a);
    }

    const mergeUnique = (arrA = [], arrB = []) => {
      const map = new Map();
      for (const x of [...arrA, ...arrB]) {
        map.set(String(x._id), x);
      }
      return Array.from(map.values());
    };

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const parsedFrom = dateFrom ? parseFlexibleDate(dateFrom, null) : null;
    if (parsedFrom) parsedFrom.setHours(0, 0, 0, 0);
    const parsedTo = dateTo ? parseFlexibleDate(dateTo, null) : null;
    if (parsedTo) parsedTo.setHours(23, 59, 59, 999);

    let rows = [];
    for (const s of students) {
      const fullName = s.fullName || s.studentName || [s.firstName, s.lastName].filter(Boolean).join(' ').trim() || 'Student';
      const adm = String(s.admissionNo || '').trim();
      const sId = String(s._id);

      if (search) {
        const hay = `${fullName} ${adm} ${s.rollNo || ''} ${s.className || ''} ${s.programName || ''} ${s.fatherName || ''}`.toLowerCase();
        if (!hay.includes(search)) continue;
      }

      const stuInvoices = mergeUnique(
        invoicesByStu.get(`ID:${sId}`),
        invoicesByStu.get(`ADM:${adm}`)
      );
      const stuPayments = mergeUnique(
        paymentsByStu.get(`ID:${sId}`),
        paymentsByStu.get(`ADM:${adm}`)
      );
      const stuReceipts = mergeUnique(
        receiptsByStu.get(`ID:${sId}`),
        receiptsByStu.get(`ADM:${adm}`)
      );
      const asg = assignmentByStu.get(`ID:${sId}`) || assignmentByStu.get(`ADM:${adm}`) || null;

      if (semesterLabel && semesterLabel !== 'ALL') {
        const matchSem = stuInvoices.some(i => String(i.semesterLabel || '').toLowerCase() === semesterLabel.toLowerCase()) ||
          String(asg?.semesterLabel || '').toLowerCase() === semesterLabel.toLowerCase();
        if (!matchSem) continue;
      }

      if (paymentMethod && paymentMethod !== 'ALL') {
        const hasMethod =
          stuPayments.some(p => String(p.paymentMethod || '').toLowerCase() === paymentMethod.toLowerCase()) ||
          stuInvoices.some(i => Number(i.paid) > 0 && String(i.paymentMethod || '').toLowerCase() === paymentMethod.toLowerCase());
        if (!hasMethod) continue;
      }

      if (parsedFrom || parsedTo) {
        const hasInRange = stuInvoices.some(i => {
          const d = parseFlexibleDate(i.issueDate || i.date || i.createdAt);
          if (parsedFrom && d < parsedFrom) return false;
          if (parsedTo && d > parsedTo) return false;
          return true;
        }) || stuPayments.some(p => {
          const d = parseFlexibleDate(p.date || p.createdAt);
          if (parsedFrom && d < parsedFrom) return false;
          if (parsedTo && d > parsedTo) return false;
          return true;
        });
        if (!hasInRange) continue;
      }

      const periodInvoices = billingMonth && billingMonth !== 'ALL'
        ? stuInvoices.filter(i => i.billingMonth === billingMonth)
        : stuInvoices;

      const priorInvoices = billingMonth && billingMonth !== 'ALL'
        ? stuInvoices.filter(i => i.billingMonth < billingMonth && i.balance > 0)
        : [];

      const openInvoices = stuInvoices.filter(i => i.balance > 0);
      const currentInvoiced = sumMoney(periodInvoices.map(i => i.netPayable));
      const currentPaid = sumMoney(periodInvoices.map(i => i.paid));
      const currentBalance = sumMoney(periodInvoices.map(i => i.balance));
      const previousOutstanding = sumMoney(priorInvoices.map(i => i.balance));
      const totalOutstanding = sumMoney(openInvoices.map(i => i.balance));
      const totalPaidAllTime = sumMoney(stuInvoices.map(i => i.paid));

      let currentStatus = 'No Invoice';
      if (periodInvoices.length > 0) {
        if (currentBalance <= 0) currentStatus = 'Paid';
        else if (periodInvoices.some(i => i.status === 'Overdue')) currentStatus = 'Overdue';
        else if (currentPaid > 0) currentStatus = 'Partial';
        else currentStatus = 'Unpaid';
      }

      if (statusFilter && statusFilter !== 'ALL') {
        if (statusFilter.toLowerCase() === 'overdue' && currentStatus !== 'Overdue' && !openInvoices.some(i => i.status === 'Overdue')) continue;
        else if (statusFilter.toLowerCase() !== 'overdue' && currentStatus.toLowerCase() !== statusFilter.toLowerCase()) continue;
      }

      const latestPeriodInv = periodInvoices[periodInvoices.length - 1] || stuInvoices[stuInvoices.length - 1] || null;
      const latestDueDate = periodInvoices.map(i => i.dueDate).filter(Boolean).pop() || latestPeriodInv?.dueDate || null;

      rows.push({
        studentId: s._id,
        admissionNo: adm,
        rollNo: s.rollNo || '',
        studentName: fullName,
        fatherName: s.fatherName || '',
        className: s.className || '',
        programName: s.programName || s.className || '',
        section: s.section || 'A',
        sessionName: s.sessionName || s.academicYear || '',
        phone: s.phone || '',
        assignmentName: asg?.feeStructureName || '',
        assignedCycleAmount: asg?.netPayablePerCycle || 0,
        currentInvoiced,
        currentPaid,
        currentBalance,
        previousOutstanding,
        totalDueWithArrears: roundMoney(currentBalance + previousOutstanding),
        totalOutstanding,
        totalPaidAllTime,
        currentStatus,
        dueDate: latestDueDate,
        latestInvoice: latestPeriodInv,
        openInvoices,
        latestReceipt: stuReceipts[0] || null,
        lastPaymentMethod: stuPayments[0]?.paymentMethod || latestPeriodInv?.paymentMethod || '',
        lastPaymentDate: stuPayments[0]?.date || null
      });
    }

    const todaysPayments = confirmedPayments.filter(p => {
      const d = parseFlexibleDate(p.date || p.createdAt);
      return d >= todayStart && d <= todayEnd;
    });

    const summary = {
      totalStudents: rows.length,
      totalInvoiced: sumMoney(rows.map(r => r.currentInvoiced)),
      totalCollectedPeriod: sumMoney(rows.map(r => r.currentPaid)),
      totalOutstandingPeriod: sumMoney(rows.map(r => r.currentBalance)),
      totalOutstandingOverall: sumMoney(rows.map(r => r.totalOutstanding)),
      fullyPaidCount: rows.filter(r => r.currentStatus === 'Paid').length,
      partialCount: rows.filter(r => r.currentStatus === 'Partial').length,
      unpaidCount: rows.filter(r => r.currentStatus === 'Unpaid').length,
      overdueCount: rows.filter(r => r.currentStatus === 'Overdue').length,
      noInvoiceCount: rows.filter(r => r.currentStatus === 'No Invoice').length,
      todaysCollection: sumMoney(todaysPayments.map(p => p.netAmount || p.amount || 0))
    };

    return NextResponse.json({
      success: true,
      data: {
        billingMonth,
        summary,
        rows,
        bankAccounts
      }
    });
  } catch (error) {
    console.error('API /fees/collect GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to load fee collection desk' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'collect');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();

    const {
      studentId,
      admissionNo,
      studentName,
      className,
      section,
      invoiceId = null,
      allocations = [],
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
      allowAdvanceCredit = false
    } = body || {};

    const discNum = Math.max(0, roundMoney(discount));
    if (discNum > 0) {
      if (!auth.perms?.discount) {
        return NextResponse.json(
          { success: false, message: `Role '${auth.user.role}' is not permitted to apply discounts during fee collection.` },
          { status: 403 }
        );
      }
      const maxLim = Number(auth.perms?.maxDiscountAmount ?? 10000);
      if (discNum > maxLim) {
        return NextResponse.json(
          { success: false, message: `Discount Rs. ${discNum.toLocaleString()} exceeds your role limit (Rs. ${maxLim.toLocaleString()}).` },
          { status: 403 }
        );
      }
    }

    const result = await recordConfirmedFeePayment({
      studentId,
      admissionNo,
      studentName,
      className,
      section,
      invoiceId,
      allocations,
      paidAmount,
      discount: discNum,
      fine: Math.max(0, roundMoney(fine)),
      paymentMethod,
      bankName,
      bankAccountId,
      transactionRef,
      chequeNumber,
      chequeDate,
      clearanceStatus,
      proofAttachment,
      paymentDate,
      remarks,
      allowAdvanceCredit: Boolean(allowAdvanceCredit),
      collectedByUser: auth.user
    });

    return NextResponse.json({
      success: true,
      data: result,
      message: `Collected Rs. ${roundMoney(paidAmount).toLocaleString()} — Official Receipt ${result.receipt?.receiptNo || ''} issued.`
    }, { status: 201 });
  } catch (error) {
    console.error('API /fees/collect POST error:', error);
    const status = String(error.message || '').toLowerCase().includes('duplicate') ? 409 : 400;
    return NextResponse.json({ success: false, message: error.message || 'Fee collection failed' }, { status });
  }
}
