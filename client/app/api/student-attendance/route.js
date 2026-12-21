import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Attendance, Student } from '@/lib/models';
import {
  escapeRegex,
  getAttendanceCode,
  getKarachiDateString,
  getKarachiDayOfMonth,
  getKarachiDayRange,
  getKarachiMonthRange,
  normalizeAttendanceStatus
} from '@/lib/attendanceUtils';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
};

export async function GET(req) {
  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const className = searchParams.get('class') || searchParams.get('className');
    const section = searchParams.get('section');
    const studentId = searchParams.get('studentId');
    const dateParam = searchParams.get('date');
    const yearParam = parseInt(searchParams.get('year') || '', 10);
    const monthParam = parseInt(searchParams.get('month') || '', 10);

    // 1. Student's own attendance history + monthly summary & calendar map
    if (studentId) {
      const orClauses = [];
      let stuDoc = null;

      if (mongoose.Types.ObjectId.isValid(studentId)) {
        const oid = new mongoose.Types.ObjectId(studentId);
        orClauses.push({ recordId: oid });
        stuDoc = await Student.findOne({
          $or: [{ _id: oid }, { user: oid }]
        })
          .select('_id user firstName lastName fullName studentName name admissionNo rollNo')
          .lean();
      } else {
        stuDoc = await Student.findOne({
          $or: [{ admissionNo: studentId }, { rollNo: studentId }]
        })
          .select('_id user firstName lastName fullName studentName name admissionNo rollNo')
          .lean();
      }

      if (stuDoc) {
        orClauses.push({ recordId: stuDoc._id });
        if (stuDoc.user) orClauses.push({ recordId: stuDoc.user });
        if (stuDoc.admissionNo) orClauses.push({ admissionNo: stuDoc.admissionNo });
        const fullName =
          stuDoc.studentName ||
          stuDoc.fullName ||
          `${stuDoc.firstName || ''} ${stuDoc.lastName || ''}`.trim() ||
          stuDoc.name ||
          '';
        if (fullName) {
          orClauses.push({
            userType: 'Student',
            name: { $regex: `^${escapeRegex(fullName)}$`, $options: 'i' }
          });
        }
      } else {
        orClauses.push({ name: studentId });
      }

      const query = { $or: orClauses };
      const hasMonthFilter =
        Number.isFinite(yearParam) &&
        yearParam >= 1990 &&
        yearParam <= 2100 &&
        Number.isFinite(monthParam) &&
        monthParam >= 1 &&
        monthParam <= 12;

      if (hasMonthFilter) {
        const { start, end } = getKarachiMonthRange(yearParam, monthParam);
        query.date = { $gte: start, $lte: end };
      }

      const records = await Attendance.find(query).sort({ date: -1, updatedAt: -1 }).lean();

      // Deduplicate by Karachi calendar day (newest record wins)
      const byDayMap = new Map();
      const days = {};
      for (const rec of records) {
        const dateStr = getKarachiDateString(rec.date);
        if (!byDayMap.has(dateStr)) {
          const normStatus = normalizeAttendanceStatus(rec.status);
          const recClean = {
            ...rec,
            status: normStatus,
            note: rec.note || rec.remarks || '',
            remarks: rec.remarks || rec.note || ''
          };
          byDayMap.set(dateStr, recClean);
          if (hasMonthFilter) {
            const dayNum = getKarachiDayOfMonth(dateStr);
            if (dayNum >= 1 && dayNum <= 31) {
              days[dayNum] = {
                status: normStatus,
                code: getAttendanceCode(normStatus),
                note: recClean.note,
                date: dateStr
              };
            }
          }
        }
      }

      const dedupedRecords = Array.from(byDayMap.values());
      const summary = {
        present: 0,
        late: 0,
        absent: 0,
        halfDay: 0,
        holiday: 0,
        total: 0,
        percentage: 0
      };

      for (const rec of dedupedRecords) {
        if (rec.status === 'Present') summary.present += 1;
        else if (rec.status === 'Late') summary.late += 1;
        else if (rec.status === 'Absent') summary.absent += 1;
        else if (rec.status === 'Half Day') summary.halfDay += 1;
        else if (rec.status === 'Holiday') summary.holiday += 1;
      }

      const activeDays = summary.present + summary.late + summary.absent + summary.halfDay;
      summary.total = activeDays;
      if (activeDays > 0) {
        const effective = summary.present + summary.late * 0.5 + summary.halfDay * 0.5;
        summary.percentage = Math.round((effective / activeDays) * 100);
      }

      return NextResponse.json(
        {
          success: true,
          data: dedupedRecords,
          summary,
          days
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 2. Class & section daily attendance register
    if (className) {
      const cleanClass = escapeRegex(className.replace(/^Class\s*/i, '').trim());
      const studentQuery = {
        className: { $regex: new RegExp(`^(Class\\s*)?${cleanClass}$`, 'i') }
      };

      if (section && section !== 'All' && section !== 'All Sections') {
        const cleanSec = escapeRegex(section.replace(/^Section\s*/i, '').trim());
        studentQuery.section = { $regex: new RegExp(`^(Section\\s*)?${cleanSec}$`, 'i') };
      }

      const students = await Student.find(studentQuery).select('-studentPhoto -photo').lean();

      const { start: startOfDay, end: endOfDay } = getKarachiDayRange(dateParam || new Date());

      const attendanceRecords = await Attendance.find({
        userType: 'Student',
        date: { $gte: startOfDay, $lte: endOfDay }
      })
        .sort({ updatedAt: -1 })
        .lean();

      const byId = new Map();
      const byAdm = new Map();
      const byName = new Map();
      attendanceRecords.forEach((att) => {
        if (att.recordId && !byId.has(String(att.recordId))) byId.set(String(att.recordId), att);
        if (att.admissionNo && !byAdm.has(String(att.admissionNo).toLowerCase())) {
          byAdm.set(String(att.admissionNo).toLowerCase(), att);
        }
        if (att.name && !byName.has(att.name.trim().toLowerCase())) {
          byName.set(att.name.trim().toLowerCase(), att);
        }
      });

      const data = students.map((st) => {
        const fullName =
          st.studentName ||
          st.fullName ||
          `${st.firstName || ''} ${st.lastName || ''}`.trim() ||
          st.name ||
          'Student';
        const att =
          byId.get(String(st._id)) ||
          (st.admissionNo ? byAdm.get(String(st.admissionNo).toLowerCase()) : null) ||
          byName.get(fullName.toLowerCase()) ||
          null;
        return {
          studentId: String(st._id),
          name: fullName,
          studentName: fullName,
          rollNo: st.rollNo || st.rollNumber || '',
          admissionNo: st.admissionNo || '',
          className: st.className,
          section: st.section,
          status: att ? normalizeAttendanceStatus(att.status) : 'Present',
          note: att ? att.note || att.remarks || '' : '',
          attendanceId: att ? String(att._id) : null
        };
      });

      return NextResponse.json(
        {
          success: true,
          data,
          hasSavedAttendance: attendanceRecords.length > 0
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // Default: recent attendance records
    const recent = await Attendance.find().sort({ createdAt: -1 }).limit(50).lean();
    return NextResponse.json(
      { success: true, data: recent },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('API /student-attendance GET error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Error loading attendance', data: [] },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req) {
  try {
    await connectDB();
    const body = await req.json();
    const { date, className, section } = body || {};

    // Accept both `attendanceData` (used by UI) and `attendance` (legacy callers)
    const recordsList = Array.isArray(body?.attendanceData)
      ? body.attendanceData
      : Array.isArray(body?.attendance)
      ? body.attendance
      : [];

    if (recordsList.length === 0) {
      return NextResponse.json(
        { success: false, message: 'No student attendance records provided.' },
        { status: 400 }
      );
    }

    const { dateStr, start: startOfDay, end: endOfDay, normalizedDate } = getKarachiDayRange(date || new Date());

    const ops = [];
    for (const item of recordsList) {
      const rawId = item.studentId || item._id || item.id;
      const studentName = String(item.studentName || item.name || '').trim();
      const status = normalizeAttendanceStatus(item.status);
      const note = String(item.note || item.remarks || '').trim();
      const admissionNo = String(item.admissionNo || '').trim();
      const rollNo = String(item.rollNo || '').trim();
      const rowClass = String(item.className || className || '').trim();
      const rowSection = String(item.section || section || '').trim();

      if (!rawId || !mongoose.Types.ObjectId.isValid(String(rawId))) {
        continue;
      }

      const recordId = new mongoose.Types.ObjectId(String(rawId));
      ops.push({
        updateOne: {
          filter: {
            recordId,
            userType: 'Student',
            date: { $gte: startOfDay, $lte: endOfDay }
          },
          update: {
            $set: {
              recordId,
              name: studentName,
              admissionNo,
              rollNo,
              className: rowClass,
              section: rowSection,
              userType: 'Student',
              date: normalizedDate,
              status,
              note,
              remarks: note
            }
          },
          upsert: true
        }
      });
    }

    if (ops.length === 0) {
      return NextResponse.json(
        { success: false, message: 'No valid student IDs found to save attendance.' },
        { status: 400 }
      );
    }

    await Attendance.bulkWrite(ops);

    return NextResponse.json(
      {
        success: true,
        savedCount: ops.length,
        date: dateStr,
        message: `Student attendance saved successfully for ${ops.length} student(s)!`
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('API /student-attendance POST error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Error saving attendance' },
      { status: 500 }
    );
  }
}
