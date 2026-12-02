import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { PhoneCallLog } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const today = new Date().toISOString().split('T')[0];

    const [total, incoming, outgoing, followUpsPending, callsToday] = await Promise.all([
      PhoneCallLog.countDocuments({}),
      PhoneCallLog.countDocuments({ callType: 'Incoming' }),
      PhoneCallLog.countDocuments({ callType: 'Outgoing' }),
      PhoneCallLog.countDocuments({ followUpStatus: 'Pending' }),
      PhoneCallLog.countDocuments({ date: today })
    ]);

    return NextResponse.json({
      success: true,
      stats: { total, incoming, outgoing, followUpsPending, callsToday }
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
