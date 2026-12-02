import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { VirtualClass } from '@/lib/models';
import { normalizeMeetUrl } from '@/app/api/virtual-class/route';

export const dynamic = 'force-dynamic';

export async function GET(req, { params }) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ success: false, message: 'Virtual class not found' }, { status: 404 });
    }
    const item = await VirtualClass.findById(id).lean();
    if (!item) return NextResponse.json({ success: false, message: 'Virtual class not found' }, { status: 404 });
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
      return NextResponse.json({ success: false, message: 'Virtual class not found' }, { status: 404 });
    }
    const body = await req.json();
    const payload = { ...body };
    if (body.host && !body.teacher) payload.teacher = body.host;
    if (body.roomUrl || body.meetCode) {
      const { code, url } = normalizeMeetUrl(body.roomUrl || body.meetCode);
      payload.meetCode = code;
      payload.roomUrl = url;
    }

    const updated = await VirtualClass.findByIdAndUpdate(id, payload, { new: true, runValidators: true }).lean();
    if (!updated) return NextResponse.json({ success: false, message: 'Record not found' }, { status: 404 });
    return NextResponse.json({ success: true, message: 'Virtual class updated successfully!', data: updated });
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
      return NextResponse.json({ success: false, message: 'Virtual class not found' }, { status: 404 });
    }
    const deleted = await VirtualClass.findByIdAndDelete(id);
    if (!deleted) return NextResponse.json({ success: false, message: 'Record not found' }, { status: 404 });
    return NextResponse.json({ success: true, message: 'Virtual class/meeting deleted successfully!' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
