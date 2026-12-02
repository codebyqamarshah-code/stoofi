import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { VirtualClass } from '@/lib/models';

export const dynamic = 'force-dynamic';

function generateMeetCode() {
  const p = () => Math.random().toString(36).substring(2, 6);
  return `${p().slice(0, 3)}-${p()}-${p().slice(0, 3)}`;
}

export function normalizeMeetUrl(codeOrUrl) {
  if (!codeOrUrl) {
    const code = generateMeetCode();
    return { code, url: `https://meet.google.com/${code}` };
  }
  const trimmed = String(codeOrUrl).trim();
  if (/^https?:\/\//i.test(trimmed)) {
    const parts = trimmed.split('/');
    const code = parts[parts.length - 1].split('?')[0];
    return { code, url: trimmed };
  }
  return { code: trimmed, url: `https://meet.google.com/${trimmed}` };
}

export async function GET(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const query = {};
    const type = searchParams.get('type');
    const status = searchParams.get('status');
    const classVal = searchParams.get('classVal');
    const host = searchParams.get('host');
    const teacher = searchParams.get('teacher');
    const audience = searchParams.get('audience');
    const search = searchParams.get('search');

    if (type) query.type = type;
    if (status && status !== 'All') query.status = status;
    if (classVal && classVal !== 'All' && classVal !== 'All Classes') query.classVal = classVal;
    if (host && host !== 'All' && host !== 'All Hosts') query.teacher = host;
    if (teacher && teacher !== 'All' && teacher !== 'All Teachers') query.teacher = teacher;
    if (audience && audience !== 'All' && audience !== 'All Audiences') query.audience = audience;
    if (search) {
      query.$or = [
        { topic: { $regex: search, $options: 'i' } },
        { teacher: { $regex: search, $options: 'i' } },
        { subject: { $regex: search, $options: 'i' } },
        { meetCode: { $regex: search, $options: 'i' } }
      ];
    }

    const classes = await VirtualClass.find(query).sort({ createdAt: -1 }).lean();
    return NextResponse.json({
      success: true,
      count: classes.length,
      data: classes.map(obj => ({
        ...obj,
        id: obj._id,
        host: obj.teacher,
        attendeesCount: obj.attendedCount || 0
      }))
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const body = await req.json();
    const teacherName = String(body.teacher || body.host || '').trim();
    if (!body.topic || !teacherName || !body.date || !body.time) {
      return NextResponse.json(
        { success: false, message: 'Topic, teacher/host, date, and time are required.' },
        { status: 400 }
      );
    }

    const type = body.type || 'class';
    const { code, url } = normalizeMeetUrl(body.roomUrl || body.meetCode);
    const created = await VirtualClass.create({
      topic: body.topic,
      type,
      provider: body.provider || 'gmeet',
      classVal: body.classVal || (type === 'meeting' ? 'General' : 'FSC OTT'),
      section: body.section || (type === 'meeting' ? 'General' : 'A'),
      subject: body.subject || 'General',
      teacher: teacherName,
      hostEmail: body.hostEmail,
      audience: body.audience || (type === 'meeting' ? 'Admin & Management' : 'All Students'),
      date: body.date,
      time: body.time,
      duration: Number(body.duration) || 45,
      meetCode: code,
      roomUrl: url,
      description: body.description,
      status: body.status || 'Scheduled',
      totalEnrolled: body.classVal && String(body.classVal).includes('All') ? 100 : 35,
      attendedCount: 0,
      createdBy: auth.user._id
    });

    return NextResponse.json(
      { success: true, message: 'Virtual class/meeting scheduled successfully!', data: created },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
