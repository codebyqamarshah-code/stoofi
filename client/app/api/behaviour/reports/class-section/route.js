import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { AssignedIncident } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const assigned = await AssignedIncident.find().lean();
    const classMap = {};

    assigned.forEach(item => {
      const key = `${item.className}_${item.section}`;
      if (!classMap[key]) {
        classMap[key] = {
          className: item.className,
          section: item.section,
          totalIncidents: 0,
          positiveIncidents: 0,
          negativeIncidents: 0,
          totalPoints: 0,
          studentsSet: new Set()
        };
      }
      classMap[key].totalIncidents += 1;
      if ((item.point || 0) > 0) classMap[key].positiveIncidents += 1;
      else classMap[key].negativeIncidents += 1;
      classMap[key].totalPoints += item.point || 0;
      classMap[key].studentsSet.add(item.admissionNo || item.studentName);
    });

    const report = Object.values(classMap).map(cls => ({
      className: cls.className,
      section: cls.section,
      totalIncidents: cls.totalIncidents,
      positiveIncidents: cls.positiveIncidents,
      negativeIncidents: cls.negativeIncidents,
      totalPoints: cls.totalPoints,
      studentsCount: cls.studentsSet.size,
      avgScore: cls.studentsSet.size > 0 ? (cls.totalPoints / cls.studentsSet.size).toFixed(1) : 0
    }));

    return NextResponse.json({ success: true, data: report });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
