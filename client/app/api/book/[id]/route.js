import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Book, BookCategory } from '@/lib/models';
import { normalizeBookPayload } from '@/lib/libraryBookHelper';

export async function GET(req, { params }) {
  try {
    await connectDB();
    const { id } = await params;
    const book = await Book.findById(id).lean();
    if (!book) {
      return NextResponse.json({ success: false, message: 'Book not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: book });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || 'Error fetching book' }, { status: 500 });
  }
}

export async function PUT(req, { params }) {
  try {
    await connectDB();
    const { id } = await params;
    const body = await req.json();
    const normalized = normalizeBookPayload(body, { partial: true });

    if (normalized.title !== undefined && !normalized.title) {
      return NextResponse.json({ success: false, message: 'Book title cannot be empty' }, { status: 400 });
    }

    if (normalized.categoryId && !normalized.category && mongoose.Types.ObjectId.isValid(normalized.categoryId)) {
      const catDoc = await BookCategory.findById(normalized.categoryId).select('name').lean().catch(() => null);
      if (catDoc?.name) normalized.category = catDoc.name;
    }

    const updated = await Book.findByIdAndUpdate(id, normalized, { new: true, runValidators: true });
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Book not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated, message: 'Book updated successfully' });
  } catch (error) {
    const status = error?.name === 'ValidationError' || error?.name === 'CastError' ? 400 : 500;
    return NextResponse.json({ success: false, message: error.message || 'Error updating book' }, { status });
  }
}

export async function DELETE(req, { params }) {
  try {
    await connectDB();
    const { id } = await params;
    const deleted = await Book.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Book not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: {}, message: 'Book deleted successfully' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || 'Error deleting book' }, { status: 500 });
  }
}
