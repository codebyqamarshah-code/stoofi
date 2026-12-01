import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Program, ProgramOffering, AcademicCategory, StudentEnrollment } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';

export async function PUT(req, { params }) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid program ID.' }, { status: 400 });
    }
    const body = await req.json();

    if (body.category && typeof body.category === 'object' && body.category._id) {
      body.category = String(body.category._id);
    }

    if (body.category && mongoose.Types.ObjectId.isValid(body.category)) {
      const cat = await AcademicCategory.findById(body.category);
      if (cat) body.categoryName = cat.name;
    } else if (body.category === '' || body.category === null || !body.category) {
      delete body.category;
    }

    const prog = await Program.findByIdAndUpdate(id, body, { new: true, runValidators: true });
    if (!prog) return NextResponse.json({ success: false, message: 'Program not found.' }, { status: 404 });
    return NextResponse.json({ success: true, data: prog });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 400 });
  }
}

export async function DELETE(req, { params }) {
  try {
    const { error: authError } = await authenticateRequest(req, {
      requireCanDelete: true,
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (authError) return authError;

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid program ID.' }, { status: 400 });
    }

    const [offeringCount, enrollmentCount] = await Promise.all([
      ProgramOffering.countDocuments({ programId: id }),
      StudentEnrollment.countDocuments({ programId: id })
    ]);
    if (offeringCount > 0) {
      return NextResponse.json({ success: false, message: `Cannot delete: ${offeringCount} offering(s) exist for this program.` }, { status: 400 });
    }
    if (enrollmentCount > 0) {
      return NextResponse.json({ success: false, message: `Cannot delete: ${enrollmentCount} student enrollment(s) reference this program.` }, { status: 400 });
    }

    const deleted = await Program.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Program not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'Program deleted successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
