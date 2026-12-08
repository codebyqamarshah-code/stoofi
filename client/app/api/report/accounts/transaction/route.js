import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeesInvoice, FeePayment, Income, Expense, Payroll } from '@/lib/models';
import {
  authorizeFeesRequest,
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
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const typeFilter = searchParams.get('type') || 'All'; // 'Credit' | 'Debit' | 'All'
    const dateFrom = searchParams.get('dateFrom') || '';
    const dateTo = searchParams.get('dateTo') || '';

    const [feePayments, activeInvoices, otherIncomes, expenses, payrolls] = await Promise.all([
      FeePayment.find({ verificationStatus: 'Confirmed', isReversed: { $ne: true } }).sort({ date: -1 }).lean(),
      FeesInvoice.find({ status: { $nin: ['Cancelled', 'Draft'] }, paid: { $gt: 0 } }).sort({ date: -1 }).lean(),
      Income.find({ status: 'Received' }).sort({ date: -1 }).lean(),
      Expense.find({ status: { $ne: 'Cancelled' } }).sort({ date: -1 }).lean(),
      Payroll.find({ status: 'Paid' }).sort({ payDate: -1 }).lean()
    ]);

    const transactions = [];
    const trackedByInv = new Map();
    const linkedIncomeIds = new Set();

    // 1. Confirmed FeePayments (Credits)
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

      const d = parseFlexibleDate(fp.date || fp.createdAt);
      transactions.push({
        _id: `fp-${fp._id}`,
        txId: fp.receiptNo || `FP-${String(fp._id).slice(-6).toUpperCase()}`,
        date: d.toISOString().slice(0, 10),
        head: 'Confirmed Student Fee Collection',
        entityName: fp.studentName || 'Student',
        type: 'Credit',
        amount: roundMoney(fp.netAmount || fp.amount || 0),
        paymentMethod: fp.paymentMethod || 'Cash',
        reference: fp.transactionRef || fp.receiptNo || 'Receipt',
        status: 'Completed',
        description: `Admission ${fp.admissionNo || 'N/A'} — Invoice(s): ${fp.invoiceNo || 'Account'}`
      });
    }

    // 2. Legacy historical invoice paid amounts not yet covered by FeePayment (NO double counting BankPayment!)
    for (const inv of activeInvoices) {
      const tracked = trackedByInv.get(String(inv._id)) || 0;
      const legacyDiff = fromPaisa(Math.max(0, toPaisa(inv.paid || 0) - toPaisa(tracked)));
      if (legacyDiff <= 0) continue;

      const d = parseFlexibleDate(inv.date || inv.createdAt);
      transactions.push({
        _id: `inv-${inv._id}`,
        txId: inv.invoiceNo || inv.challanNo || `LEG-${String(inv._id).slice(-6).toUpperCase()}`,
        date: d.toISOString().slice(0, 10),
        head: `Student Fee Collection (${inv.className || 'Program'})`,
        entityName: inv.student || 'Student',
        type: 'Credit',
        amount: legacyDiff,
        paymentMethod: inv.paymentMethod || 'Cash',
        reference: inv.invoiceNo || inv.challanNo || 'LEGACY',
        status: 'Completed',
        description: `${inv.feeType || 'Tuition Fee'} — Admission ${inv.admissionNo || 'N/A'}`
      });
    }

    // 3. Other Account Incomes (skipping fee auto-sync entries)
    for (const inc of otherIncomes) {
      if (linkedIncomeIds.has(String(inc._id))) continue;
      if (inc.categoryName === 'Student Tuition & Academic Fees' && feePayments.some(fp => fp.receiptNo === inc.receiptNo)) continue;
      const d = parseFlexibleDate(inc.date || inc.createdAt);
      transactions.push({
        _id: `inc-${inc._id}`,
        txId: inc.receiptNo || `INC-${String(inc._id).slice(-6).toUpperCase()}`,
        date: d.toISOString().slice(0, 10),
        head: inc.title || 'Income Entry',
        entityName: inc.payerName || inc.categoryName || 'Payer',
        type: 'Credit',
        amount: roundMoney(inc.amount || 0),
        paymentMethod: inc.paymentMethod || 'Cash',
        reference: inc.referenceNo || inc.receiptNo || 'INC',
        status: 'Completed',
        description: inc.description || inc.categoryName || 'Accounts Income'
      });
    }

    // 4. Real Expenses (Debits)
    for (const exp of expenses) {
      const d = parseFlexibleDate(exp.date || exp.createdAt);
      transactions.push({
        _id: `exp-${exp._id}`,
        txId: exp.voucherNo || `EXP-${String(exp._id).slice(-6).toUpperCase()}`,
        date: d.toISOString().slice(0, 10),
        head: exp.title || 'Operational Expense',
        entityName: exp.payeeName || exp.categoryName || 'Vendor',
        type: 'Debit',
        amount: roundMoney(exp.amount || 0),
        paymentMethod: exp.paymentMethod || 'Cash',
        reference: exp.referenceNo || exp.voucherNo || 'EXP',
        status: exp.status || 'Paid',
        description: exp.description || exp.categoryName || 'Expense Disbursement'
      });
    }

    // 5. Real Paid Payrolls (Debits)
    for (const pay of payrolls) {
      const d = parseFlexibleDate(pay.payDate || pay.paymentDate || pay.createdAt);
      transactions.push({
        _id: `pay-${pay._id}`,
        txId: `SAL-${String(pay._id).slice(-6).toUpperCase()}`,
        date: d.toISOString().slice(0, 10),
        head: `Staff Salary — ${pay.month || ''} ${pay.year || ''}`.trim(),
        entityName: pay.staffName || 'Staff Member',
        type: 'Debit',
        amount: roundMoney(pay.netSalary || pay.basicSalary || 0),
        paymentMethod: pay.paymentMethod || 'Bank Transfer',
        reference: pay.employeeId || 'PAYROLL',
        status: 'Paid',
        description: pay.designation || 'Payroll Disbursement'
      });
    }

    let filtered = transactions.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (typeFilter && typeFilter !== 'All' && typeFilter !== 'ALL') {
      filtered = filtered.filter(t => t.type.toLowerCase() === typeFilter.toLowerCase());
    }
    if (dateFrom) filtered = filtered.filter(t => t.date >= dateFrom);
    if (dateTo) filtered = filtered.filter(t => t.date <= dateTo);
    if (search) {
      filtered = filtered.filter(t =>
        String(t.head || '').toLowerCase().includes(search) ||
        String(t.entityName || '').toLowerCase().includes(search) ||
        String(t.txId || '').toLowerCase().includes(search) ||
        String(t.reference || '').toLowerCase().includes(search)
      );
    }

    const totalCredits = roundMoney(filtered.filter(t => t.type === 'Credit').reduce((s, t) => fromPaisa(toPaisa(s) + toPaisa(t.amount)), 0));
    const totalDebits = roundMoney(filtered.filter(t => t.type === 'Debit').reduce((s, t) => fromPaisa(toPaisa(s) + toPaisa(t.amount)), 0));
    const netBalance = fromPaisa(toPaisa(totalCredits) - toPaisa(totalDebits));

    return NextResponse.json({
      success: true,
      metrics: {
        totalCredits,
        totalDebits,
        netBalance,
        count: filtered.length
      },
      data: filtered
    });
  } catch (err) {
    console.error('API /report/accounts/transaction GET error:', err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
