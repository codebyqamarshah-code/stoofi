import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { TeacherEvaluationSettings } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    let settings = await TeacherEvaluationSettings.findOne().lean();
    if (!settings) {
      settings = await TeacherEvaluationSettings.create({
        criteria: [
          { id: 1, name: 'Communication Skills', weight: 20 },
          { id: 2, name: 'Subject Knowledge', weight: 25 },
          { id: 3, name: 'Classroom Management', weight: 20 },
          { id: 4, name: 'Punctuality & Attendance', weight: 15 },
          { id: 5, name: 'Student Engagement', weight: 20 }
        ]
      });
    }
    return NextResponse.json({ success: true, data: settings });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

async function saveSettings(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const body = await req.json();
    let settings = await TeacherEvaluationSettings.findOne();
    if (!settings) {
      settings = await TeacherEvaluationSettings.create(body);
    } else {
      settings = await TeacherEvaluationSettings.findByIdAndUpdate(settings._id, body, { new: true });
    }
    return NextResponse.json({ success: true, data: settings, message: 'Evaluation settings saved' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req) {
  return saveSettings(req);
}

export async function PUT(req) {
  return saveSettings(req);
}
