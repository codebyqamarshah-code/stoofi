import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { Payment, Subscription, User } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { method = 'jazzcash', amount = 5000, trxId } = await req.json();
    if (!trxId || String(trxId).trim().length < 4) {
      return NextResponse.json({ success: false, message: 'Please enter a valid Transaction Reference / Trx ID.' }, { status: 400 });
    }

    const user = auth.user;
    const endDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const payment = await Payment.create({
      userId: user._id,
      schoolName: user.schoolName || 'Pak Royal College',
      adminName: user.fullName || user.username || 'User',
      adminEmail: user.email,
      provider: method,
      providerTransactionId: String(trxId).trim(),
      providerReference: `SUB-${Date.now()}`,
      plan: 'Premium',
      amount: Number(amount) || 5000,
      currency: 'PKR',
      status: 'completed',
      paidAt: new Date()
    });

    await User.findByIdAndUpdate(user._id, {
      $set: {
        subscription: {
          plan: 'Premium',
          status: 'Active',
          startDate: new Date(),
          endDate
        }
      }
    }).catch(() => {});

    await Subscription.findOneAndUpdate(
      { adminEmail: user.email },
      {
        $set: {
          userId: user._id,
          schoolName: user.schoolName || 'Pak Royal College',
          adminEmail: user.email,
          plan: 'Premium',
          status: 'active',
          currentPeriodStart: new Date(),
          currentPeriodEnd: endDate
        }
      },
      { upsert: true, new: true }
    ).catch(() => {});

    return NextResponse.json({ success: true, data: payment, message: 'Subscription renewed successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
