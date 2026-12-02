import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { ExamType } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await connectDB();
    let examTypes = await ExamType.find().lean();
    if (!examTypes || examTypes.length === 0) {
      examTypes = [
        { _id: 'et-1', name: 'First Term Examination 2026' },
        { _id: 'et-2', name: 'Mid Term Examination 2026' },
        { _id: 'et-3', name: 'Final Term Examination 2026' },
        { _id: 'et-4', name: 'Monthly Class Assessment' }
      ];
    }
    return NextResponse.json({ success: true, data: examTypes });
  } catch (error) {
    console.error('API /exam-type GET error:', error);
    return NextResponse.json({
      success: true,
      data: [
        { _id: 'et-1', name: 'First Term Examination 2026' },
        { _id: 'et-2', name: 'Mid Term Examination 2026' },
        { _id: 'et-3', name: 'Final Term Examination 2026' },
        { _id: 'et-4', name: 'Monthly Class Assessment' }
      ]
    });
  }
}

export async function POST(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const body = await req.json();
    if (!body?.name?.trim()) {
      return NextResponse.json({ success: false, message: 'Exam type name is required' }, { status: 400 });
    }
    const created = await ExamType.create({ name: body.name.trim(), isActive: body.isActive !== false });
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
