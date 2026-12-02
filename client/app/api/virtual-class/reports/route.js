import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { VirtualClass } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || 'class';
    const query = { type };

    const classVal = searchParams.get('classVal');
    const section = searchParams.get('section');
    const host = searchParams.get('host');
    const teacher = searchParams.get('teacher');
    const audience = searchParams.get('audience');
    const fromDate = searchParams.get('fromDate');
    const toDate = searchParams.get('toDate');

    if (classVal && classVal !== 'All' && classVal !== 'All Classes') query.classVal = classVal;
    if (section && section !== 'All' && section !== 'All Sections') query.section = section;
    if (host && host !== 'All' && host !== 'All Hosts') query.teacher = host;
    if (teacher && teacher !== 'All' && teacher !== 'All Teachers') query.teacher = teacher;
    if (audience && audience !== 'All' && audience !== 'All Audiences') query.audience = audience;
    if (fromDate && toDate) query.date = { $gte: fromDate, $lte: toDate };
    else if (fromDate) query.date = { $gte: fromDate };
    else if (toDate) query.date = { $lte: toDate };

    const records = await VirtualClass.find(query).sort({ date: -1, createdAt: -1 }).lean();
    const totalClasses = records.length;
    const liveClasses = records.filter(r => r.status === 'Live').length;
    const completedClasses = records.filter(r => r.status === 'Completed').length;
    const totalDurationMins = records.reduce((acc, r) => acc + (r.duration || 0), 0);
    const totalEnrolled = records.reduce((acc, r) => acc + (r.totalEnrolled || 0), 0);
    const totalAttended = records.reduce((acc, r) => acc + (r.attendedCount || 0), 0);
    const avgAttendance = totalEnrolled > 0 ? ((totalAttended / totalEnrolled) * 100).toFixed(1) : '0';

    return NextResponse.json({
      success: true,
      stats: {
        totalClasses,
        liveClasses,
        completedClasses,
        totalHours: (totalDurationMins / 60).toFixed(1),
        totalAttended,
        totalEnrolled,
        avgAttendance: `${avgAttendance}%`
      },
      data: records.map(obj => ({
        ...obj,
        id: obj._id,
        host: obj.teacher,
        attendeesCount: obj.attendedCount || 0,
        percentage: obj.totalEnrolled > 0 ? `${(((obj.attendedCount || 0) / obj.totalEnrolled) * 100).toFixed(1)}%` : '0%'
      }))
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
