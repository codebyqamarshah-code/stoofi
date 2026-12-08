import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeesInvoice, FeePayment, Expense, Payroll } from '@/lib/models';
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
    const type = searchParams.get('type') || 'ALL';
    const method = searchParams.get('method') || 'ALL';
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    const [feePayments, invoices, expenses, payrolls] = await Promise.all([
      FeePayment.find({ verificationStatus: 'Confirmed', isReversed: { $ne: true } }).sort({ date: -1 }).lean(),
      FeesInvoice.find({ status: { $nin: ['Cancelled', 'Draft'] }, paid: { $gt: 0 } }).sort({ createdAt: -1 }).lean(),
      Expense.find({ status: { $ne: 'Cancelled' } }).sort({ createdAt: -1 }).lean(),
      Payroll.find({ status: 'Paid' }).sort({ createdAt: -1 }).lean()
    ]);

    const transactions = [];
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

      transactions.push({
        id: fp.receiptNo || `TXN-RCP-${String(fp._id).slice(-6).toUpperCase()}`,
        rawId: fp._id,
        type: 'Student Fee',
        party: fp.studentName || 'Student',
        detail: `Confirmed Receipt (${fp.invoiceNo || 'Fee Account'})`,
        amount: roundMoney(fp.netAmount || fp.amount),
        direction: 'INFLOW',
        paymentMethod: fp.paymentMethod || 'Cash',
        date: fp.date || fp.createdAt,
        referenceNo: fp.receiptNo || fp.transactionRef || 'REC',
        status: 'Completed',
        createdBy: fp.collectedByName || 'Accounts Officer'
      });
    }

    // Legacy historical FeesInvoice.paid not yet in FeePayment (NO double counting BankPayment!)
    for (const inv of invoices) {
      const tracked = trackedByInv.get(String(inv._id)) || 0;
      const legacyDiff = fromPaisa(Math.max(0, toPaisa(inv.paid || 0) - toPaisa(tracked)));
      if (legacyDiff <= 0) continue;
      transactions.push({
        id: `TXN-FEE-${String(inv._id).slice(-8).toUpperCase()}`,
        rawId: inv._id,
        type: 'Student Fee',
        party: inv.student || 'Student',
        detail: `${inv.className || ''} ${inv.section ? `(${inv.section})` : ''} - ${inv.feeType || 'Tuition Fee'}`.trim(),
        amount: legacyDiff,
        direction: 'INFLOW',
        paymentMethod: inv.paymentMethod || 'Cash',
        date: inv.date || inv.createdAt,
        referenceNo: inv.invoiceNo || inv.challanNo || 'REF-FEE',
        status: 'Completed',
        createdBy: 'Legacy Counter'
      });
    }

    for (const exp of expenses) {
      transactions.push({
        id: `TXN-EXP-${String(exp._id).slice(-8).toUpperCase()}`,
        rawId: exp._id,
        type: 'Expense',
        party: exp.payeeName || exp.categoryName || 'Vendor',
        detail: exp.title || 'School Operational Expense',
        amount: roundMoney(exp.amount),
        direction: 'OUTFLOW',
        paymentMethod: exp.paymentMethod || 'Cash',
        date: exp.date || exp.createdAt,
        referenceNo: exp.referenceNo || exp.voucherNo || 'EXP-REF',
        status: exp.status || 'Paid',
        createdBy: exp.createdByName || 'Accounts Officer'
      });
    }

    for (const p of payrolls) {
      transactions.push({
        id: `TXN-SAL-${String(p._id).slice(-8).toUpperCase()}`,
        rawId: p._id,
        type: 'Salary',
        party: p.staffName || 'Staff Member',
        detail: `Salary for ${p.month || ''} ${p.year || ''} (${p.designation || 'Staff'})`.trim(),
        amount: roundMoney(p.netSalary || p.basicSalary),
        direction: 'OUTFLOW',
        paymentMethod: p.paymentMethod || 'Cash',
        date: p.payDate || p.createdAt,
        referenceNo: p.employeeId || 'SAL-PAY',
        status: p.status || 'Paid',
        createdBy: 'Payroll Admin'
      });
    }

    let filtered = transactions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    if (type !== 'ALL') filtered = filtered.filter(t => t.type === type);
    if (method !== 'ALL') filtered = filtered.filter(t => String(t.paymentMethod || '').toLowerCase() === method.toLowerCase());
    if (startDate || endDate) {
      const s = startDate ? parseFlexibleDate(startDate) : null;
      if (s) s.setHours(0, 0, 0, 0);
      const e = endDate ? parseFlexibleDate(endDate) : null;
      if (e) e.setHours(23, 59, 59, 999);
      filtered = filtered.filter(t => {
        const d = parseFlexibleDate(t.date);
        if (s && d < s) return false;
        if (e && d > e) return false;
        return true;
      });
    }
    if (search) {
      filtered = filtered.filter(t =>
        String(t.party || '').toLowerCase().includes(search) ||
        String(t.detail || '').toLowerCase().includes(search) ||
        String(t.id || '').toLowerCase().includes(search) ||
        String(t.referenceNo || '').toLowerCase().includes(search)
      );
    }

    return NextResponse.json({ success: true, data: filtered });
  } catch (error) {
    console.error('API /accountant/transactions GET error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
