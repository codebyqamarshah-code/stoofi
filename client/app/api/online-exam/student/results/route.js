import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { OnlineExamResult } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const user = auth.user;
    const query = {
      $or: [
        { userId: user._id },
        ...(user.referenceId ? [{ studentId: user.referenceId }] : [])
      ]
    };
    const results = await OnlineExamResult.find(query).sort({ submittedAt: -1 }).lean();
    return NextResponse.json({ success: true, count: results.length, data: results });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
