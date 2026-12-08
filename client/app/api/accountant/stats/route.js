import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  FeesInvoice,
  FeePayment,
  Expense,
  Payroll,
  Student,
  Staff,
  FinancialAuditLog
} from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  ensureFeesSystemBootstrapped,
  fromPaisa,
  parseFlexibleDate,
  roundMoney,
  toPaisa
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'reports');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const range = searchParams.get('range') || 'month';
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');

    const now = new Date();
    let filterStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    let filterEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    if (range === 'today') {
      filterStart = new Date();
      filterStart.setHours(0, 0, 0, 0);
      filterEnd = new Date();
      filterEnd.setHours(23, 59, 59, 999);
    } else if (range === 'week') {
      const day = now.getDay();
      const diff = now.getDate() - day + (day === 0 ? -6 : 1);
      filterStart = new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0, 0);
      filterEnd = new Date();
      filterEnd.setHours(23, 59, 59, 999);
    } else if (range === 'year') {
      filterStart = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      filterEnd = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
    } else if (range === 'custom' && startDateParam && endDateParam) {
      filterStart = parseFlexibleDate(startDateParam, filterStart);
      filterStart.setHours(0, 0, 0, 0);
      filterEnd = parseFlexibleDate(endDateParam, filterEnd);
      filterEnd.setHours(23, 59, 59, 999);
    }

    const [
      allInvoices,
      confirmedPayments,
      allExpenses,
      allPayrolls,
      studentsCount,
      staffCount,
      recentAudits
    ] = await Promise.all([
      FeesInvoice.find({ status: { $nin: ['Cancelled', 'Draft'] } }).sort({ createdAt: -1 }).lean(),
      FeePayment.find({ verificationStatus: 'Confirmed', isReversed: { $ne: true } }).sort({ date: -1 }).lean(),
      Expense.find({ status: { $ne: 'Cancelled' } }).sort({ date: -1, createdAt: -1 }).lean(),
      Payroll.find({}).sort({ payDate: -1, createdAt: -1 }).lean(),
      Student.countDocuments({ status: { $nin: ['Disabled'] } }),
      Staff.countDocuments(),
      FinancialAuditLog.find().sort({ createdAt: -1 }).limit(10).lean()
    ]);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyChart = monthNames.map(name => ({ month: name, income: 0, expense: 0 }));

    let totalFeeCollection = 0;
    let todayCollection = 0;
    let monthlyCollection = 0;
    let filteredPeriodCollection = 0;
    let pendingFees = 0;
    let overdueFees = 0;

    const trackedByInv = new Map();
    const recordCollection = (amt, dVal) => {
      const val = roundMoney(amt);
      if (val <= 0) return;
      const d = parseFlexibleDate(dVal);
      totalFeeCollection = fromPaisa(toPaisa(totalFeeCollection) + toPaisa(val));
      if (d >= todayStart && d <= todayEnd) todayCollection = fromPaisa(toPaisa(todayCollection) + toPaisa(val));
      if (d >= monthStart && d <= monthEnd) monthlyCollection = fromPaisa(toPaisa(monthlyCollection) + toPaisa(val));
      if (d >= filterStart && d <= filterEnd) filteredPeriodCollection = fromPaisa(toPaisa(filteredPeriodCollection) + toPaisa(val));
      if (d.getFullYear() === now.getFullYear()) {
        monthlyChart[d.getMonth()].income = fromPaisa(toPaisa(monthlyChart[d.getMonth()].income) + toPaisa(val));
      }
    };

    for (const fp of confirmedPayments) {
      if (Array.isArray(fp.allocations) && fp.allocations.length > 0) {
        for (const a of fp.allocations) {
          const k = String(a.invoiceId);
          trackedByInv.set(k, fromPaisa(toPaisa(trackedByInv.get(k) || 0) + toPaisa(a.allocatedAmount)));
        }
      } else if (fp.invoiceId) {
        const k = String(fp.invoiceId);
        trackedByInv.set(k, fromPaisa(toPaisa(trackedByInv.get(k) || 0) + toPaisa(fp.netAmount || fp.amount)));
      }
      recordCollection(fp.netAmount || fp.amount, fp.date || fp.createdAt);
    }

    // Legacy FeesInvoice.paid not tracked in FeePayment (never add BankPayment double-count!)
    for (const inv of allInvoices) {
      const t = computeInvoiceTotals(inv);
      const tracked = trackedByInv.get(String(inv._id)) || 0;
      const legacyDiff = fromPaisa(Math.max(0, toPaisa(t.paid) - toPaisa(tracked)));
      if (legacyDiff > 0) {
        recordCollection(legacyDiff, inv.date || inv.createdAt);
      }

      if (t.balance > 0) {
        pendingFees = fromPaisa(toPaisa(pendingFees) + toPaisa(t.balance));
        if (t.status === 'Overdue') {
          overdueFees = fromPaisa(toPaisa(overdueFees) + toPaisa(t.balance));
        }
      }
    }

    let totalExpensesFiltered = 0;
    for (const exp of allExpenses) {
      const amt = roundMoney(exp.amount);
      const expDate = parseFlexibleDate(exp.date || exp.createdAt);
      if (expDate >= filterStart && expDate <= filterEnd) {
        totalExpensesFiltered = fromPaisa(toPaisa(totalExpensesFiltered) + toPaisa(amt));
      }
      if (expDate.getFullYear() === now.getFullYear()) {
        monthlyChart[expDate.getMonth()].expense = fromPaisa(toPaisa(monthlyChart[expDate.getMonth()].expense) + toPaisa(amt));
      }
    }

    let staffSalaryPaidFiltered = 0;
    for (const pay of allPayrolls) {
      if (pay.status !== 'Paid') continue;
      const amt = roundMoney(pay.netSalary || pay.basicSalary);
      const payDate = parseFlexibleDate(pay.payDate || pay.createdAt);
      if (payDate >= filterStart && payDate <= filterEnd) {
        staffSalaryPaidFiltered = fromPaisa(toPaisa(staffSalaryPaidFiltered) + toPaisa(amt));
      }
    }

    const netIncome = fromPaisa(toPaisa(filteredPeriodCollection) - toPaisa(totalExpensesFiltered) - toPaisa(staffSalaryPaidFiltered));

    const recentPayments = allInvoices
      .filter(i => (Number(i.paid) || 0) > 0)
      .slice(0, 7)
      .map(i => ({
        id: i._id,
        invoiceNo: i.invoiceNo || i.challanNo || `INV-${String(i._id).slice(-6)}`,
        studentName: i.student || 'Student',
        className: i.className || '',
        amount: roundMoney(i.paid),
        paymentMethod: i.paymentMethod || 'Cash',
        date: i.date || i.createdAt,
        status: i.status || 'Paid'
      }));

    const recentExpensesList = allExpenses.slice(0, 7).map(e => ({
      id: e._id,
      title: e.title,
      category: e.categoryName || 'General',
      amount: roundMoney(e.amount),
      paymentMethod: e.paymentMethod,
      date: e.date || e.createdAt,
      status: e.status || 'Paid'
    }));

    const pendingStudentPayments = allInvoices
      .map(i => ({ ...i, ...computeInvoiceTotals(i) }))
      .filter(i => i.balance > 0)
      .slice(0, 7)
      .map(i => ({
        id: i._id,
        invoiceNo: i.invoiceNo || i.challanNo,
        studentName: i.student,
        className: i.className,
        remainingAmount: i.balance,
        dueDate: i.dueDate || null,
        status: i.status
      }));

    return NextResponse.json({
      success: true,
      data: {
        range,
        summary: {
          totalFeeCollection,
          todayCollection,
          monthlyCollection,
          filteredPeriodCollection,
          pendingFees,
          overdueFees,
          totalExpenses: totalExpensesFiltered,
          staffSalaryPaid: staffSalaryPaidFiltered,
          netIncome,
          studentsCount,
          staffCount
        },
        charts: { monthly: monthlyChart },
        recentPayments,
        recentExpenses: recentExpensesList,
        pendingStudentPayments,
        auditLogs: recentAudits
      }
    });
  } catch (err) {
    console.error('Accountant stats error:', err);
    return NextResponse.json({ success: false, message: 'Failed to load accountant statistics: ' + err.message }, { status: 500 });
  }
}
