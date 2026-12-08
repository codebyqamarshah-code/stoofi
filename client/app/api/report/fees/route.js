import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  FeesInvoice,
  FeePayment,
  PaymentReceipt,
  FeeDiscount,
  BankPayment,
  FeeCarryForwardBatch,
  Student,
  WalletTransaction,
  WalletRefund
} from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  deriveBillingMonth,
  ensureFeesSystemBootstrapped,
  fromPaisa,
  parseFlexibleDate,
  roundMoney,
  sumMoney,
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
    const type = (searchParams.get('type') || 'overview').toLowerCase();
    const billingMonth = searchParams.get('billingMonth') || 'ALL';
    const sessionName = searchParams.get('sessionName') || 'ALL';
    const programName = searchParams.get('programName') || 'ALL';
    const className = searchParams.get('class') || searchParams.get('className') || 'ALL';
    const section = searchParams.get('section') || 'ALL';
    const status = searchParams.get('status') || 'ALL';
    const paymentMethod = searchParams.get('paymentMethod') || 'ALL';
    const dateFrom = searchParams.get('dateFrom') || '';
    const dateTo = searchParams.get('dateTo') || '';
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const parsedFrom = dateFrom ? parseFlexibleDate(dateFrom, null) : null;
    if (parsedFrom) parsedFrom.setHours(0, 0, 0, 0);
    const parsedTo = dateTo ? parseFlexibleDate(dateTo, null) : null;
    if (parsedTo) parsedTo.setHours(23, 59, 59, 999);

    const [
      invoicesRaw,
      paymentsRaw,
      receiptsRaw,
      discountsRaw,
      bankPaymentsRaw,
      carryBatches,
      students,
      walletTx,
      walletRefunds
    ] = await Promise.all([
      FeesInvoice.find({ status: { $nin: ['Cancelled', 'Draft'] } }).sort({ issueDate: -1, createdAt: -1 }).lean(),
      FeePayment.find({ verificationStatus: 'Confirmed', isReversed: { $ne: true } }).sort({ date: -1 }).lean(),
      PaymentReceipt.find({ status: 'Issued' }).sort({ paymentDate: -1 }).lean(),
      FeeDiscount.find({}).sort({ createdAt: -1 }).lean(),
      BankPayment.find({}).sort({ createdAt: -1 }).lean(),
      FeeCarryForwardBatch.find({}).sort({ createdAt: -1 }).lean(),
      Student.find({ status: { $nin: ['Disabled'] } }).select('firstName lastName fullName admissionNo rollNo className programName section sessionName phone carryForwardAmount').lean(),
      WalletTransaction.find({}).sort({ createdAt: -1 }).limit(100).lean(),
      WalletRefund.find({}).sort({ createdAt: -1 }).limit(100).lean()
    ]);

    const normalizedInvoices = invoicesRaw.map(inv => ({
      ...inv,
      billingMonth: inv.billingMonth || deriveBillingMonth(inv.issueDate || inv.date || inv.createdAt),
      ...computeInvoiceTotals(inv)
    }));

    const matchesFilter = (inv) => {
      if (billingMonth && billingMonth !== 'ALL' && inv.billingMonth !== billingMonth) return false;
      if (sessionName && sessionName !== 'ALL') {
        const hay = `${inv.sessionName || ''} ${inv.academicYear || ''}`.toLowerCase();
        if (!hay.includes(sessionName.toLowerCase())) return false;
      }
      if (programName && programName !== 'ALL') {
        const hay = `${inv.programName || ''} ${inv.className || ''}`.toLowerCase();
        if (hay.indexOf(programName.toLowerCase()) === -1) return false;
      }
      if (className && className !== 'ALL' && String(inv.className || '').toLowerCase() !== className.toLowerCase()) return false;
      if (section && section !== 'ALL' && String(inv.section || '').toLowerCase() !== section.toLowerCase()) return false;
      if (status && status !== 'ALL' && String(inv.status || '').toLowerCase() !== status.toLowerCase()) return false;
      if (paymentMethod && paymentMethod !== 'ALL' && String(inv.paymentMethod || '').toLowerCase() !== paymentMethod.toLowerCase()) return false;
      if (parsedFrom || parsedTo) {
        const d = parseFlexibleDate(inv.issueDate || inv.date || inv.createdAt);
        if (parsedFrom && d < parsedFrom) return false;
        if (parsedTo && d > parsedTo) return false;
      }
      if (search) {
        const hay = `${inv.invoiceNo || ''} ${inv.challanNo || ''} ${inv.student || ''} ${inv.admissionNo || ''} ${inv.programName || ''} ${inv.className || ''} ${inv.feeType || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    };

    const filteredInvoices = normalizedInvoices.filter(matchesFilter);

    const filterPayment = (p) => {
      if (paymentMethod && paymentMethod !== 'ALL' && String(p.paymentMethod || '').toLowerCase() !== paymentMethod.toLowerCase()) return false;
      if (parsedFrom || parsedTo) {
        const d = parseFlexibleDate(p.date || p.createdAt);
        if (parsedFrom && d < parsedFrom) return false;
        if (parsedTo && d > parsedTo) return false;
      }
      if (search) {
        const hay = `${p.receiptNo || ''} ${p.studentName || ''} ${p.admissionNo || ''} ${p.transactionRef || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    };
    const filteredPayments = paymentsRaw.filter(filterPayment);

    // Authoritative collection totals (FeePayment + legacy invoice.paid not already in FeePayment — zero BankPayment double counting!)
    const paymentSumByInv = new Map();
    for (const p of paymentsRaw) {
      if (Array.isArray(p.allocations) && p.allocations.length > 0) {
        for (const a of p.allocations) {
          const k = String(a.invoiceId);
          paymentSumByInv.set(k, fromPaisa(toPaisa(paymentSumByInv.get(k) || 0) + toPaisa(a.allocatedAmount || 0)));
        }
      } else if (p.invoiceId) {
        const k = String(p.invoiceId);
        paymentSumByInv.set(k, fromPaisa(toPaisa(paymentSumByInv.get(k) || 0) + toPaisa(p.netAmount || p.amount || 0)));
      }
    }

    const totalInvoiced = sumMoney(filteredInvoices.map(i => i.netPayable));
    const totalCollectedFromInvoices = sumMoney(filteredInvoices.map(i => i.paid));
    const totalOutstanding = sumMoney(filteredInvoices.map(i => i.balance));
    const totalDiscounts = sumMoney(filteredInvoices.map(i => i.approvedDiscount));
    const totalFines = sumMoney(filteredInvoices.map(i => i.applicableFine));
    const overdueList = filteredInvoices.filter(i => i.status === 'Overdue');
    const unpaidPartialList = filteredInvoices.filter(i => i.balance > 0);

    // Groupings
    const byProgram = {};
    const byClassSection = {};
    const byMonth = {};
    for (const inv of filteredInvoices) {
      const prog = inv.programName || inv.className || 'Unassigned Program';
      if (!byProgram[prog]) byProgram[prog] = { program: prog, count: 0, billed: 0, paid: 0, balance: 0, discount: 0, fine: 0 };
      byProgram[prog].count++;
      byProgram[prog].billed = fromPaisa(toPaisa(byProgram[prog].billed) + toPaisa(inv.netPayable));
      byProgram[prog].paid = fromPaisa(toPaisa(byProgram[prog].paid) + toPaisa(inv.paid));
      byProgram[prog].balance = fromPaisa(toPaisa(byProgram[prog].balance) + toPaisa(inv.balance));
      byProgram[prog].discount = fromPaisa(toPaisa(byProgram[prog].discount) + toPaisa(inv.approvedDiscount));
      byProgram[prog].fine = fromPaisa(toPaisa(byProgram[prog].fine) + toPaisa(inv.applicableFine));

      const csKey = `${inv.className || 'Class'} (${inv.section || 'A'})`;
      if (!byClassSection[csKey]) byClassSection[csKey] = { classSection: csKey, count: 0, billed: 0, paid: 0, balance: 0 };
      byClassSection[csKey].count++;
      byClassSection[csKey].billed = fromPaisa(toPaisa(byClassSection[csKey].billed) + toPaisa(inv.netPayable));
      byClassSection[csKey].paid = fromPaisa(toPaisa(byClassSection[csKey].paid) + toPaisa(inv.paid));
      byClassSection[csKey].balance = fromPaisa(toPaisa(byClassSection[csKey].balance) + toPaisa(inv.balance));

      const bm = inv.billingMonth || 'Unknown';
      if (!byMonth[bm]) byMonth[bm] = { billingMonth: bm, count: 0, billed: 0, paid: 0, balance: 0 };
      byMonth[bm].count++;
      byMonth[bm].billed = fromPaisa(toPaisa(byMonth[bm].billed) + toPaisa(inv.netPayable));
      byMonth[bm].paid = fromPaisa(toPaisa(byMonth[bm].paid) + toPaisa(inv.paid));
      byMonth[bm].balance = fromPaisa(toPaisa(byMonth[bm].balance) + toPaisa(inv.balance));
    }

    // Method breakdown (combining confirmed FeePayments + legacy invoice payments not backed by FeePayment)
    const byMethod = {};
    const addMethodAmt = (method, amt) => {
      if (!amt || amt <= 0) return;
      const m = method || 'Cash';
      if (!byMethod[m]) byMethod[m] = { paymentMethod: m, transactions: 0, amount: 0 };
      byMethod[m].transactions++;
      byMethod[m].amount = fromPaisa(toPaisa(byMethod[m].amount) + toPaisa(amt));
    };
    for (const p of filteredPayments) {
      addMethodAmt(p.paymentMethod, p.netAmount || p.amount);
    }
    for (const inv of filteredInvoices) {
      const tracked = paymentSumByInv.get(String(inv._id)) || 0;
      const legacyDiff = fromPaisa(Math.max(0, toPaisa(inv.paid) - toPaisa(tracked)));
      if (legacyDiff > 0) addMethodAmt(inv.paymentMethod || 'Cash', legacyDiff);
    }

    // Cashier-wise collection
    const byCashier = {};
    for (const r of receiptsRaw) {
      if (parsedFrom || parsedTo) {
        const d = parseFlexibleDate(r.paymentDate || r.createdAt);
        if (parsedFrom && d < parsedFrom) continue;
        if (parsedTo && d > parsedTo) continue;
      }
      const cName = r.receivedBy || 'Cashier';
      if (!byCashier[cName]) byCashier[cName] = { cashier: cName, role: r.receivedByRole || 'Accountant', receipts: 0, totalCollected: 0 };
      byCashier[cName].receipts++;
      byCashier[cName].totalCollected = fromPaisa(toPaisa(byCashier[cName].totalCollected) + toPaisa(r.receivedAmount));
    }

    // Student balance & defaulter sheet
    const stuMap = new Map(students.map(s => [String(s._id), s]));
    const stuBalMap = {};
    for (const inv of filteredInvoices) {
      const adm = inv.admissionNo || String(inv.studentId || inv.student);
      if (!stuBalMap[adm]) {
        const sObj = inv.studentId ? stuMap.get(String(inv.studentId)) : null;
        stuBalMap[adm] = {
          studentId: inv.studentId || sObj?._id || '',
          admissionNo: inv.admissionNo || 'N/A',
          studentName: inv.student || sObj?.fullName || 'Student',
          programName: inv.programName || inv.className || '—',
          section: inv.section || 'A',
          phone: sObj?.phone || '',
          invoiceCount: 0,
          totalBilled: 0,
          totalPaid: 0,
          totalDiscount: 0,
          totalFine: 0,
          outstandingBalance: 0,
          overdueCount: 0,
          earliestDueDate: null
        };
      }
      const entry = stuBalMap[adm];
      entry.invoiceCount++;
      entry.totalBilled = fromPaisa(toPaisa(entry.totalBilled) + toPaisa(inv.netPayable));
      entry.totalPaid = fromPaisa(toPaisa(entry.totalPaid) + toPaisa(inv.paid));
      entry.totalDiscount = fromPaisa(toPaisa(entry.totalDiscount) + toPaisa(inv.approvedDiscount));
      entry.totalFine = fromPaisa(toPaisa(entry.totalFine) + toPaisa(inv.applicableFine));
      entry.outstandingBalance = fromPaisa(toPaisa(entry.outstandingBalance) + toPaisa(inv.balance));
      if (inv.status === 'Overdue') entry.overdueCount++;
      if (inv.balance > 0 && inv.dueDate) {
        const d = parseFlexibleDate(inv.dueDate, null);
        if (d && (!entry.earliestDueDate || d < new Date(entry.earliestDueDate))) entry.earliestDueDate = d;
      }
    }

    const studentBalances = Object.values(stuBalMap).sort((a, b) => b.outstandingBalance - a.outstandingBalance);
    const defaulters = studentBalances.filter(s => s.outstandingBalance > 0);

    // Unified payment transactions list
    const paymentRows = [
      ...filteredPayments.map(p => ({
        _id: p._id,
        receiptNo: p.receiptNo || '—',
        date: p.date || p.createdAt,
        studentName: p.studentName,
        admissionNo: p.admissionNo || '—',
        invoiceNo: p.invoiceNo || '—',
        paymentMethod: p.paymentMethod || 'Cash',
        transactionRef: p.transactionRef || '—',
        amount: roundMoney(p.netAmount || p.amount),
        collectedBy: p.collectedByName || 'Cashier',
        source: 'Official Receipt'
      })),
      ...filteredInvoices
        .map(inv => {
          const tracked = paymentSumByInv.get(String(inv._id)) || 0;
          const legacyDiff = fromPaisa(Math.max(0, toPaisa(inv.paid) - toPaisa(tracked)));
          if (legacyDiff <= 0) return null;
          return {
            _id: `leg-${inv._id}`,
            receiptNo: inv.challanNo || inv.invoiceNo || 'LEGACY',
            date: inv.date || inv.createdAt,
            studentName: inv.student,
            admissionNo: inv.admissionNo || '—',
            invoiceNo: inv.invoiceNo || inv.challanNo || '—',
            paymentMethod: inv.paymentMethod || 'Cash',
            transactionRef: 'Legacy Counter',
            amount: legacyDiff,
            collectedBy: 'Legacy Counter',
            source: 'Historical Invoice'
          };
        })
        .filter(Boolean)
    ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return NextResponse.json({
      success: true,
      reportType: type,
      summary: {
        totalInvoices: filteredInvoices.length,
        totalInvoiced,
        totalCollected: totalCollectedFromInvoices,
        totalOutstanding,
        totalDiscounts,
        totalFines,
        overdueCount: overdueList.length,
        overdueAmount: sumMoney(overdueList.map(i => i.balance)),
        defaultersCount: defaulters.length,
        pendingBankCount: bankPaymentsRaw.filter(b => b.status === 'Pending').length,
        pendingBankAmount: sumMoney(bankPaymentsRaw.filter(b => b.status === 'Pending').map(b => b.amount)),
        carryForwardTotal: sumMoney(carryBatches.filter(b => b.status === 'Completed').map(b => b.totalAmountTransferred))
      },
      data: {
        invoices: filteredInvoices,
        payments: paymentRows,
        receipts: receiptsRaw,
        discounts: discountsRaw,
        finesInvoices: filteredInvoices.filter(i => i.applicableFine > 0),
        waiverInvoices: filteredInvoices.filter(i => i.approvedDiscount > 0),
        dueInvoices: unpaidPartialList,
        studentBalances,
        defaulters,
        byProgram: Object.values(byProgram).sort((a, b) => b.billed - a.billed),
        byClassSection: Object.values(byClassSection).sort((a, b) => b.billed - a.billed),
        byMonth: Object.values(byMonth).sort((a, b) => a.billingMonth.localeCompare(b.billingMonth)),
        byMethod: Object.values(byMethod).sort((a, b) => b.amount - a.amount),
        byCashier: Object.values(byCashier).sort((a, b) => b.totalCollected - a.totalCollected),
        bankPayments: bankPaymentsRaw,
        carryBatches,
        walletTransactions: walletTx,
        walletRefunds
      }
    });
  } catch (error) {
    console.error('API /report/fees GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to generate fee report' }, { status: 500 });
  }
}
