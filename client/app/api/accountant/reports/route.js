import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeesInvoice, FeePayment, Expense, Payroll, Student, Staff } from '@/lib/models';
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
    const type = searchParams.get('type') || 'daily';
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');
    const monthParam = searchParams.get('month');
    const yearParam = searchParams.get('year') || String(new Date().getFullYear());

    const now = new Date();
    let startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    let endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    if (type === 'daily') {
      const target = startDateParam ? parseFlexibleDate(startDateParam, now) : now;
      startDate = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 0, 0, 0, 0);
      endDate = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 23, 59, 59, 999);
    } else if (type === 'weekly') {
      const d = startDateParam ? parseFlexibleDate(startDateParam, now) : now;
      const day = d.getDay();
      const diffToMon = d.getDate() - day + (day === 0 ? -6 : 1);
      startDate = new Date(d.getFullYear(), d.getMonth(), diffToMon, 0, 0, 0, 0);
      endDate = new Date(startDate.getTime() + 6 * 24 * 60 * 60 * 1000);
      endDate.setHours(23, 59, 59, 999);
    } else if (type === 'monthly') {
      let targetYear = now.getFullYear();
      let targetMonth = now.getMonth();
      if (monthParam) {
        const parts = monthParam.split('-');
        if (parts.length === 2) {
          targetYear = parseInt(parts[0], 10);
          targetMonth = parseInt(parts[1], 10) - 1;
        }
      }
      startDate = new Date(targetYear, targetMonth, 1, 0, 0, 0, 0);
      endDate = new Date(targetYear, targetMonth + 1, 0, 23, 59, 59, 999);
    } else if (type === 'annual') {
      const y = parseInt(yearParam, 10) || now.getFullYear();
      startDate = new Date(y, 0, 1, 0, 0, 0, 0);
      endDate = new Date(y, 11, 31, 23, 59, 59, 999);
    } else if (startDateParam && endDateParam) {
      startDate = parseFlexibleDate(startDateParam, startDate);
      endDate = parseFlexibleDate(endDateParam, endDate);
      endDate.setHours(23, 59, 59, 999);
    }

    const [invoices, feePayments, expenses, payrolls, students, staffMembers] = await Promise.all([
      FeesInvoice.find({ status: { $nin: ['Cancelled', 'Draft'] } }).sort({ createdAt: -1 }).lean(),
      FeePayment.find({ verificationStatus: 'Confirmed', isReversed: { $ne: true } }).sort({ date: -1 }).lean(),
      Expense.find({ status: { $ne: 'Cancelled' } }).sort({ createdAt: -1 }).lean(),
      Payroll.find({ status: 'Paid' }).sort({ createdAt: -1 }).lean(),
      Student.find({}).select('firstName lastName fullName rollNo admissionNo className section').lean(),
      Staff.find({}).select('name employeeId designation department basicSalary').lean()
    ]);

    const collectionsInRange = [];
    let totalFeeCollection = 0;
    const trackedByInv = new Map();

    for (const fp of feePayments) {
      if (Array.isArray(fp.allocations) && fp.allocations.length > 0) {
        for (const a of fp.allocations) {
          const k = String(a.invoiceId);
          trackedByInv.set(k, fromPaisa(toPaisa(trackedByInv.get(k) || 0) + toPaisa(a.allocatedAmount)));
        }
      } else if (fp.invoiceId) {
        const k = String(fp.invoiceId);
        trackedByInv.set(k, fromPaisa(toPaisa(trackedByInv.get(k) || 0) + toPaisa(fp.netAmount || fp.amount)));
      }

      const d = parseFlexibleDate(fp.date || fp.createdAt);
      if (d >= startDate && d <= endDate) {
        const amt = roundMoney(fp.netAmount ?? fp.amount);
        totalFeeCollection = fromPaisa(toPaisa(totalFeeCollection) + toPaisa(amt));
        collectionsInRange.push({
          id: fp._id.toString(),
          type: 'Official Receipt',
          reference: fp.receiptNo || fp.transactionRef || 'Cash Desk',
          name: fp.studentName,
          amount: amt,
          method: fp.paymentMethod || 'Cash',
          date: d,
          status: 'Paid'
        });
      }
    }

    // Legacy invoices not in FeePayment (NO double counting BankPayments!)
    for (const inv of invoices) {
      const tracked = trackedByInv.get(String(inv._id)) || 0;
      const legacyDiff = fromPaisa(Math.max(0, toPaisa(inv.paid || 0) - toPaisa(tracked)));
      if (legacyDiff <= 0) continue;

      const d = parseFlexibleDate(inv.date || inv.createdAt);
      if (d >= startDate && d <= endDate) {
        totalFeeCollection = fromPaisa(toPaisa(totalFeeCollection) + toPaisa(legacyDiff));
        collectionsInRange.push({
          id: `leg-${inv._id}`,
          type: 'Fee Invoice',
          reference: inv.invoiceNo || inv.challanNo || 'Legacy',
          name: inv.student,
          amount: legacyDiff,
          method: inv.paymentMethod || 'Cash',
          date: d,
          status: 'Paid'
        });
      }
    }

    const expensesInRange = [];
    let totalExpenses = 0;
    const categoryTotals = {};
    for (const e of expenses) {
      const d = parseFlexibleDate(e.date || e.createdAt);
      if (d >= startDate && d <= endDate) {
        const amt = roundMoney(e.amount);
        totalExpenses = fromPaisa(toPaisa(totalExpenses) + toPaisa(amt));
        const cat = e.categoryName || e.category || 'General';
        categoryTotals[cat] = fromPaisa(toPaisa(categoryTotals[cat] || 0) + toPaisa(amt));
        expensesInRange.push({
          id: e._id.toString(),
          title: e.title || 'Expense',
          category: cat,
          vendor: e.payeeName || e.vendor || 'N/A',
          amount: amt,
          method: e.paymentMethod || 'Cash',
          invoiceNo: e.voucherNo || e.referenceNo || 'N/A',
          date: d
        });
      }
    }

    const salariesInRange = [];
    let totalSalaryPaid = 0;
    for (const p of payrolls) {
      const d = parseFlexibleDate(p.payDate || p.paymentDate || p.createdAt);
      if (d >= startDate && d <= endDate) {
        const amt = roundMoney(p.netSalary ?? p.basicSalary);
        totalSalaryPaid = fromPaisa(toPaisa(totalSalaryPaid) + toPaisa(amt));
        salariesInRange.push({
          id: p._id.toString(),
          employeeId: p.employeeId || 'N/A',
          name: p.staffName || 'Staff Member',
          month: p.month || 'Current',
          year: p.year || yearParam,
          amount: amt,
          method: p.paymentMethod || 'Cash',
          date: d,
          status: p.status || 'Paid'
        });
      }
    }

    const outstandingList = [];
    let totalOutstanding = 0;
    for (const inv of invoices) {
      const t = computeInvoiceTotals(inv);
      if (t.balance > 0) {
        totalOutstanding = fromPaisa(toPaisa(totalOutstanding) + toPaisa(t.balance));
        outstandingList.push({
          id: inv._id.toString(),
          invoiceNo: inv.invoiceNo || inv.challanNo,
          studentName: inv.student,
          admissionNo: inv.admissionNo,
          className: inv.className,
          section: inv.section,
          totalAmount: t.netPayable,
          paidAmount: t.paid,
          balance: t.balance,
          dueDate: inv.dueDate,
          isOverdue: t.status === 'Overdue',
          status: t.status
        });
      }
    }

    const netIncome = fromPaisa(toPaisa(totalFeeCollection) - toPaisa(totalExpenses) - toPaisa(totalSalaryPaid));

    return NextResponse.json({
      success: true,
      reportType: type,
      period: { startDate, endDate },
      summary: {
        totalFeeCollection,
        totalExpenses,
        totalSalaryPaid,
        totalOutstanding,
        netIncome,
        collectionCount: collectionsInRange.length,
        expenseCount: expensesInRange.length,
        salaryCount: salariesInRange.length,
        outstandingCount: outstandingList.length,
        totalStudents: students.length,
        totalStaff: staffMembers.length
      },
      collectionsInRange,
      expensesInRange,
      salariesInRange,
      outstandingList,
      categoryBreakdown: Object.entries(categoryTotals).map(([category, amount]) => ({ category, amount }))
    });
  } catch (error) {
    console.error('API /accountant/reports error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
