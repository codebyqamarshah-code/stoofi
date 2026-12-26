import { NextResponse } from 'next/server';
import { verifyToken } from '@/lib/jwt-secret';
import { buildNotificationFilter } from '@/lib/authHelpers';
import { connectDB } from '@/lib/db';
import { User, Notification } from '@/lib/models';

export async function GET(req) {
  try {
    await connectDB();
    const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);

    let caller = null;
    try {
      const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
      let token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
      if (!token && req.cookies && typeof req.cookies.get === 'function') {
        token = req.cookies.get('token')?.value;
      }
      if (token && token !== 'null' && token !== 'undefined' && !token.startsWith('mock_')) {
        const decoded = verifyToken(token);
        if (decoded?.id) {
          caller = await User.findById(decoded.id).select('_id role').lean();
        }
      }
    } catch (_) {
      caller = null;
    }

    const activeStudents = await User.countDocuments({ role: 'Student', lastLogin: { $gte: tenMinsAgo } });
    const activeTeachers = await User.countDocuments({ role: 'Teacher', lastLogin: { $gte: tenMinsAgo } });

    const notifications = caller
      ? await Notification.find(buildNotificationFilter(caller.role, caller._id))
          .sort({ createdAt: -1 })
          .limit(20)
          .lean()
      : [];

    const pendingApprovalsCount =
      caller?.role === 'Super Admin'
        ? await User.countDocuments({ $or: [{ approvalStatus: 'pending' }, { status: 'Pending' }] })
        : 0;

    return NextResponse.json({
      success: true,
      data: {
        activeStudents,
        activeTeachers,
        pendingApprovalsCount,
        notifications: notifications || []
      }
    });
  } catch (error) {
    console.error('API /dashboard/live-updates error:', error);
    return NextResponse.json({
      success: true,
      data: {
        activeStudents: 0,
        activeTeachers: 0,
        pendingApprovalsCount: 0,
        notifications: []
      }
    });
  }
}
