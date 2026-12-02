import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { WalletDeposit, WalletTransaction, Student } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const today = new Date().toISOString().split('T')[0];

    const [txns, pendingDeposits, activeWallets, todayTxns] = await Promise.all([
      WalletTransaction.find().select('amount').lean(),
      WalletDeposit.countDocuments({ status: 'Pending' }),
      Student.countDocuments({ status: 'Active' }),
      WalletTransaction.countDocuments({ date: today })
    ]);

    const totalBalance = (txns || []).reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    return NextResponse.json({
      success: true,
      data: {
        totalBalance,
        activeWallets,
        pendingDeposits,
        todayTxns
      }
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
