import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { Staff, Teacher } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Teacher not found' }, { status: 404 });
    }
    const item = (await Teacher.findById(id).lean()) || (await Staff.findById(id).lean());
    if (!item) {
      return NextResponse.json({ success: false, message: 'Teacher not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: item });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Teacher not found' }, { status: 404 });
    }
    const body = await req.json();
    const updated =
      (await Teacher.findByIdAndUpdate(id, body, { new: true })) ||
      (await Staff.findByIdAndUpdate(id, body, { new: true }));
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Teacher not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  try {
    const auth = await authenticateRequest(req, { requireCanDelete: true });
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Teacher not found' }, { status: 404 });
    }
    const deletedTeacher = await Teacher.findByIdAndDelete(id);
    const deletedStaff = !deletedTeacher ? await Staff.findByIdAndDelete(id) : null;
    if (!deletedTeacher && !deletedStaff) {
      return NextResponse.json({ success: false, message: 'Teacher not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: {}, message: 'Teacher deleted successfully' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
