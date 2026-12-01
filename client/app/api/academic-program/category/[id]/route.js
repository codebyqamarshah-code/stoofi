import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { AcademicCategory, Program, ProgramOffering } from '@/lib/models';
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
      return NextResponse.json({ success: false, message: 'Invalid category ID.' }, { status: 400 });
    }
    const body = await req.json();
    const cat = await AcademicCategory.findByIdAndUpdate(id, body, { new: true, runValidators: true });
    if (!cat) return NextResponse.json({ success: false, message: 'Category not found.' }, { status: 404 });
    return NextResponse.json({ success: true, data: cat });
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
      return NextResponse.json({ success: false, message: 'Invalid category ID.' }, { status: 400 });
    }

    const [programCount, offeringCount] = await Promise.all([
      Program.countDocuments({ category: id }),
      ProgramOffering.countDocuments({ categoryId: id })
    ]);
    if (programCount > 0) {
      return NextResponse.json({ success: false, message: `Cannot delete: ${programCount} program(s) are linked to this category.` }, { status: 400 });
    }
    if (offeringCount > 0) {
      return NextResponse.json({ success: false, message: `Cannot delete: ${offeringCount} offering(s) reference this category.` }, { status: 400 });
    }

    const deleted = await AcademicCategory.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Category not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: 'Category deleted successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
