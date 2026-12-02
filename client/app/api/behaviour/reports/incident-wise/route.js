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
    const incidentMap = {};

    assigned.forEach(item => {
      const key = item.incidentTitle;
      if (!incidentMap[key]) {
        incidentMap[key] = {
          incidentTitle: item.incidentTitle,
          point: item.point,
          pointType: item.pointType,
          totalCount: 0,
          studentsSet: new Set(),
          classesSet: new Set(),
          lastDate: item.incidentDate
        };
      }
      incidentMap[key].totalCount += 1;
      incidentMap[key].studentsSet.add(item.admissionNo || item.studentName);
      incidentMap[key].classesSet.add(`${item.className} (${item.section})`);
      if (item.incidentDate > incidentMap[key].lastDate) {
        incidentMap[key].lastDate = item.incidentDate;
      }
    });

    const report = Object.values(incidentMap).map(inc => ({
      incidentTitle: inc.incidentTitle,
      point: inc.point,
      pointType: inc.pointType,
      totalCount: inc.totalCount,
      uniqueStudentsCount: inc.studentsSet.size,
      affectedClasses: Array.from(inc.classesSet).join(', '),
      lastDate: inc.lastDate
    }));

    return NextResponse.json({ success: true, data: report });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
