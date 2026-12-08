import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeePayment, FeesInvoice, Income, Expense, Payroll } from '@/lib/models';
import {
  authorizeFeesRequest,
  ensureFeesSystemBootstrapped,
  fromPaisa,
  parseFlexibleDate,
  roundMoney,
  toPaisa
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'reports');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const fiscalYear = parseInt(searchParams.get('year') || String(new Date().getFullYear()), 10);

    const [feePayments, activeInvoices, otherIncomes, expenses, payrolls] = await Promise.all([
      FeePayment.find({ verificationStatus: 'Confirmed', isReversed: { $ne: true } }).lean(),
      FeesInvoice.find({ status: { $nin: ['Cancelled', 'Draft'] }, paid: { $gt: 0 } }).lean(),
      Income.find({ status: 'Received' }).lean(),
      Expense.find({ status: { $ne: 'Cancelled' } }).lean(),
      Payroll.find({ status: 'Paid' }).lean()
    ]);

    const incomeByHead = {};
    const expenseByHead = {};
    const monthlyMap = {};
    MONTH_LABELS.forEach((m, idx) => {
      monthlyMap[idx] = { month: `${m} ${fiscalYear}`, income: 0, expense: 0, surplus: 0 };
    });

    const addIncome = (head, amt, dateVal) => {
      const d = parseFlexibleDate(dateVal);
      if (d.getFullYear() !== fiscalYear) return;
      const val = roundMoney(amt);
      if (val <= 0) return;
      incomeByHead[head] = fromPaisa(toPaisa(incomeByHead[head] || 0) + toPaisa(val));
      monthlyMap[d.getMonth()].income = fromPaisa(toPaisa(monthlyMap[d.getMonth()].income) + toPaisa(val));
    };

    const addExpense = (head, amt, dateVal) => {
      const d = parseFlexibleDate(dateVal);
      if (d.getFullYear() !== fiscalYear) return;
      const val = roundMoney(amt);
      if (val <= 0) return;
      expenseByHead[head] = fromPaisa(toPaisa(expenseByHead[head] || 0) + toPaisa(val));
      monthlyMap[d.getMonth()].expense = fromPaisa(toPaisa(monthlyMap[d.getMonth()].expense) + toPaisa(val));
    };

    // 1. Confirmed FeePayments + legacy invoice paid not backed by FeePayment (NO double counting!)
    const trackedByInv = new Map();
    const linkedIncomeIds = new Set();
    for (const fp of feePayments) {
      if (fp.incomeId) linkedIncomeIds.add(String(fp.incomeId));
      if (Array.isArray(fp.allocations) && fp.allocations.length > 0) {
        for (const a of fp.allocations) {
          const k = String(a.invoiceId);
          trackedByInv.set(k, fromPaisa(toPaisa(trackedByInv.get(k) || 0) + toPaisa(a.allocatedAmount)));
        }
      } else if (fp.invoiceId) {
        const k = String(fp.invoiceId);
        trackedByInv.set(k, fromPaisa(toPaisa(trackedByInv.get(k) || 0) + toPaisa(fp.netAmount || fp.amount)));
      }
      addIncome('Student Tuition & Academic Fees', fp.netAmount || fp.amount || 0, fp.date || fp.createdAt);
    }

    for (const inv of activeInvoices) {
      const tracked = trackedByInv.get(String(inv._id)) || 0;
      const legacyDiff = fromPaisa(Math.max(0, toPaisa(inv.paid || 0) - toPaisa(tracked)));
      if (legacyDiff > 0) {
        addIncome('Student Tuition & Academic Fees', legacyDiff, inv.date || inv.createdAt);
      }
    }

    // 2. Other non-fee Account Income
    for (const inc of otherIncomes) {
      if (linkedIncomeIds.has(String(inc._id))) continue;
      if (inc.categoryName === 'Student Tuition & Academic Fees' && feePayments.some(fp => fp.receiptNo === inc.receiptNo)) continue;
      addIncome(inc.categoryName || 'Miscellaneous Revenue', inc.amount || 0, inc.date || inc.createdAt);
    }

    // 3. Real Expenses & Paid Payroll
    for (const exp of expenses) {
      addExpense(exp.categoryName || exp.category || 'Operational Expenses', exp.amount || 0, exp.date || exp.createdAt);
    }
    for (const pay of payrolls) {
      addExpense('Faculty & Staff Payroll', pay.netSalary || pay.basicSalary || 0, pay.payDate || pay.paymentDate || pay.createdAt);
    }

    const totalIncome = roundMoney(Object.values(incomeByHead).reduce((s, v) => fromPaisa(toPaisa(s) + toPaisa(v)), 0));
    const totalExpense = roundMoney(Object.values(expenseByHead).reduce((s, v) => fromPaisa(toPaisa(s) + toPaisa(v)), 0));
    const netSurplus = fromPaisa(toPaisa(totalIncome) - toPaisa(totalExpense));
    const netMarginPercent = totalIncome > 0 ? ((netSurplus / totalIncome) * 100).toFixed(1) : '0.0';

    const incomeBreakdown = Object.entries(incomeByHead)
      .map(([head, amount]) => ({
        head,
        amount,
        percentage: totalIncome > 0 ? Number(((amount / totalIncome) * 100).toFixed(1)) : 0
      }))
      .sort((a, b) => b.amount - a.amount);

    const expenseBreakdown = Object.entries(expenseByHead)
      .map(([head, amount]) => ({
        head,
        amount,
        percentage: totalExpense > 0 ? Number(((amount / totalExpense) * 100).toFixed(1)) : 0
      }))
      .sort((a, b) => b.amount - a.amount);

    const monthlyTrends = Object.values(monthlyMap).map(m => ({
      ...m,
      surplus: fromPaisa(toPaisa(m.income) - toPaisa(m.expense))
    }));

    return NextResponse.json({
      success: true,
      fiscalYear: String(fiscalYear),
      metrics: {
        totalIncome,
        totalExpense,
        netSurplus,
        netMarginPercent
      },
      incomeBreakdown,
      expenseBreakdown,
      monthlyTrends
    });
  } catch (err) {
    console.error('API /report/accounts/profit-loss GET error:', err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
