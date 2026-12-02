import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { Staff, Teacher, Department, StaffAttendance, Leave } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    const [staffCount, teacherCount, deptCount, attendanceToday, leavesApproved] = await Promise.all([
      Staff.countDocuments({}),
      Teacher.countDocuments({}),
      Department.countDocuments({}),
      StaffAttendance.find({ date: { $gte: startOfDay, $lte: endOfDay } }).select('status').lean(),
      Leave.countDocuments({ status: 'Approved' })
    ]);

    const totalStaff = staffCount || teacherCount || 0;
    const presentToday = (attendanceToday || []).filter(
      a => !a.status || /^present$/i.test(String(a.status).trim())
    ).length;

    return NextResponse.json({
      success: true,
      data: {
        totalStaff,
        presentToday,
        onLeave: leavesApproved || 0,
        totalDepartments: deptCount || 0
      }
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
