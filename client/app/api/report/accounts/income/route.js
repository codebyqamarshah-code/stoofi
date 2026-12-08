import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeePayment, FeesInvoice, Income } from '@/lib/models';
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
    const category = searchParams.get('category');
    const paymentMethod = searchParams.get('paymentMethod');
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const [feePayments, activeInvoices, otherIncomes] = await Promise.all([
      FeePayment.find({ verificationStatus: 'Confirmed', isReversed: { $ne: true } }).sort({ date: -1 }).lean(),
      FeesInvoice.find({ status: { $nin: ['Cancelled', 'Draft'] }, paid: { $gt: 0 } }).sort({ date: -1 }).lean(),
      Income.find({ status: 'Received' }).sort({ date: -1 }).lean()
    ]);

    const trackedPaymentByInvoice = new Map();
    const linkedIncomeIds = new Set();
    const records = [];

    for (const fp of feePayments) {
      if (fp.incomeId) linkedIncomeIds.add(String(fp.incomeId));
      if (Array.isArray(fp.allocations) && fp.allocations.length > 0) {
        for (const a of fp.allocations) {
          const k = String(a.invoiceId);
          trackedPaymentByInvoice.set(k, fromPaisa(toPaisa(trackedPaymentByInvoice.get(k) || 0) + toPaisa(a.allocatedAmount)));
        }
      } else if (fp.invoiceId) {
        const k = String(fp.invoiceId);
        trackedPaymentByInvoice.set(k, fromPaisa(toPaisa(trackedPaymentByInvoice.get(k) || 0) + toPaisa(fp.netAmount || fp.amount)));
      }

      const d = parseFlexibleDate(fp.date || fp.createdAt);
      records.push({
        receiptNo: fp.receiptNo || `FP-${String(fp._id).slice(-6)}`,
        date: d.toISOString().split('T')[0],
        source: `Student Fee — ${fp.studentName || 'Student'}${fp.invoiceNo ? ` (${fp.invoiceNo})` : ''}`,
        studentName: fp.studentName || 'Student',
        rollNo: fp.admissionNo || '—',
        category: 'Student Tuition & Academic Fees',
        amount: roundMoney(fp.netAmount || fp.amount || 0),
        paymentMethod: fp.paymentMethod || 'Cash',
        bankName: fp.bankName || (String(fp.paymentMethod || '').toLowerCase() === 'cash' ? 'Campus Cash Desk' : 'College Bank Account'),
        status: 'Confirmed',
        receivedBy: fp.collectedByName || 'Accounts Officer'
      });
    }

    // Legacy FeesInvoice.paid not yet represented in FeePayment (NO double counting!)
    for (const inv of activeInvoices) {
      const tracked = trackedPaymentByInvoice.get(String(inv._id)) || 0;
      const legacyDiff = fromPaisa(Math.max(0, toPaisa(inv.paid || 0) - toPaisa(tracked)));
      if (legacyDiff <= 0) continue;

      const d = parseFlexibleDate(inv.date || inv.createdAt);
      records.push({
        receiptNo: inv.invoiceNo || inv.challanNo || `LEG-${String(inv._id).slice(-6)}`,
        date: d.toISOString().split('T')[0],
        source: `${inv.feeType || 'Tuition Fee'} — ${inv.student || 'Student'}`,
        studentName: inv.student || 'Student',
        rollNo: inv.admissionNo || inv.rollNo || '—',
        category: 'Student Tuition & Academic Fees',
        amount: legacyDiff,
        paymentMethod: inv.paymentMethod || 'Cash',
        bankName: String(inv.paymentMethod || '').toLowerCase().includes('bank') ? 'College Bank Account' : 'Campus Cash Desk',
        status: 'Confirmed',
        receivedBy: 'Legacy Counter'
      });
    }

    // Non-fee misc Income entries from Accounts module (skipping auto-created fee incomes already mapped above)
    for (const inc of otherIncomes) {
      if (linkedIncomeIds.has(String(inc._id))) continue;
      if (inc.categoryName === 'Student Tuition & Academic Fees' && feePayments.some(fp => fp.receiptNo === inc.receiptNo)) continue;
      const d = parseFlexibleDate(inc.date || inc.createdAt);
      records.push({
        receiptNo: inc.receiptNo || `INC-${String(inc._id).slice(-6)}`,
        date: d.toISOString().split('T')[0],
        source: inc.title || 'General Income',
        studentName: inc.payerName || 'Payer',
        rollNo: inc.referenceNo || '—',
        category: inc.categoryName || 'General Revenue',
        amount: roundMoney(inc.amount || 0),
        paymentMethod: inc.paymentMethod || 'Cash',
        bankName: inc.bankAccountName || 'Campus Cash Desk',
        status: inc.status || 'Received',
        receivedBy: inc.createdByName || 'Accounts Officer'
      });
    }

    let filtered = records.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (category && category !== 'All') {
      filtered = filtered.filter(r => String(r.category || '').toLowerCase().includes(category.toLowerCase()));
    }
    if (paymentMethod && paymentMethod !== 'All') {
      filtered = filtered.filter(r => String(r.paymentMethod || '').toLowerCase().includes(paymentMethod.toLowerCase()));
    }
    if (search) {
      filtered = filtered.filter(r =>
        String(r.source || '').toLowerCase().includes(search) ||
        String(r.studentName || '').toLowerCase().includes(search) ||
        String(r.receiptNo || '').toLowerCase().includes(search) ||
        String(r.rollNo || '').toLowerCase().includes(search)
      );
    }

    const totalIncome = roundMoney(filtered.reduce((s, r) => fromPaisa(toPaisa(s) + toPaisa(r.amount)), 0));
    const cashIncome = roundMoney(
      filtered
        .filter(r => String(r.paymentMethod || '').toLowerCase() === 'cash')
        .reduce((s, r) => fromPaisa(toPaisa(s) + toPaisa(r.amount)), 0)
    );
    const bankIncome = fromPaisa(Math.max(0, toPaisa(totalIncome) - toPaisa(cashIncome)));

    return NextResponse.json({
      success: true,
      metrics: {
        totalIncome,
        bankIncome,
        cashIncome,
        totalReceipts: filtered.length,
        avgTicket: filtered.length > 0 ? Math.round(totalIncome / filtered.length) : 0
      },
      data: filtered
    });
  } catch (err) {
    console.error('API /report/accounts/income GET error:', err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
