import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  FeesGroup,
  FeesType,
  FeeStructure,
  StudentFeeAssignment,
  FeesInvoice,
  BankPayment,
  FeePayment
} from '@/lib/models';
import { authorizeFeesRequest, ensureFeesSystemBootstrapped, computeInvoiceTotals, sumMoney } from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const [groups, types, structures, assignmentsCount, invoicesRaw, bankPayments, feePayments] = await Promise.all([
      FeesGroup.find().sort({ sortOrder: 1, createdAt: -1 }).lean(),
      FeesType.find().populate('feesGroup').sort({ createdAt: -1 }).lean(),
      FeeStructure.find({ isActive: true }).sort({ createdAt: -1 }).lean(),
      StudentFeeAssignment.countDocuments({ status: 'Active' }),
      FeesInvoice.find({ status: { $ne: 'Cancelled' } }).sort({ createdAt: -1 }).lean(),
      BankPayment.find().sort({ createdAt: -1 }).lean(),
      FeePayment.find({ verificationStatus: 'Confirmed', isReversed: { $ne: true } }).sort({ date: -1 }).lean()
    ]);

    const normalizedInvoices = invoicesRaw.map(inv => ({
      ...inv,
      ...computeInvoiceTotals(inv)
    }));

    const activeInvoices = normalizedInvoices.filter(i => i.status !== 'Draft');
    const totalInvoiced = sumMoney(activeInvoices.map(i => i.netPayable));
    const totalCollectedFromInvoices = sumMoney(activeInvoices.map(i => i.paid));
    // Only add unallocated advance payments not already reflected in invoices (no double-counting!)
    const unallocatedAdvancePayments = sumMoney(
      feePayments.map(p => p.unallocatedCreditAmount || 0)
    );
    const totalCollected = sumMoney([totalCollectedFromInvoices, unallocatedAdvancePayments]);
    const totalPending = sumMoney(activeInvoices.map(i => i.balance));
    const paidInvoicesCount = activeInvoices.filter(i => i.status === 'Paid').length;
    const overdueInvoicesCount = activeInvoices.filter(i => i.status === 'Overdue').length;
    const pendingBankCount = bankPayments.filter(b => b.status === 'Pending').length;

    return NextResponse.json({
      success: true,
      data: {
        groups,
        types,
        structures,
        recentInvoices: normalizedInvoices.slice(0, 15),
        metrics: {
          totalInvoiced,
          totalCollected,
          totalPending,
          totalInvoices: activeInvoices.length,
          paidInvoicesCount,
          overdueInvoicesCount,
          pendingBankCount,
          totalGroups: groups.length,
          totalTypes: types.length,
          totalStructures: structures.length,
          activeAssignments: assignmentsCount
        }
      }
    });
  } catch (error) {
    console.error('API /fees GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch fees overview' }, { status: 500 });
  }
}
