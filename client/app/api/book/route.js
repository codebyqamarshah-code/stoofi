import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Book, BookCategory } from '@/lib/models';
import { normalizeBookPayload } from '@/lib/libraryBookHelper';

export async function GET(req) {
  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const categoryId = searchParams.get('categoryId');

    const query = {};
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { author: { $regex: search, $options: 'i' } },
        { bookNo: { $regex: search, $options: 'i' } },
        { isbnNo: { $regex: search, $options: 'i' } },
        { subject: { $regex: search, $options: 'i' } }
      ];
    }
    if (categoryId && categoryId !== 'ALL') {
      query.categoryId = categoryId;
    }

    const books = await Book.find(query).sort({ createdAt: -1 }).lean();
    return NextResponse.json({ success: true, data: books });
  } catch (error) {
    console.error('API /book GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch books' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await connectDB();
    const body = await req.json();
    const normalized = normalizeBookPayload(body, { partial: false });

    if (!normalized.title) {
      return NextResponse.json({ success: false, message: 'Book title is required' }, { status: 400 });
    }

    if (normalized.categoryId && !normalized.category && mongoose.Types.ObjectId.isValid(normalized.categoryId)) {
      const catDoc = await BookCategory.findById(normalized.categoryId).select('name').lean().catch(() => null);
      if (catDoc?.name) normalized.category = catDoc.name;
    }

    const created = await Book.create(normalized);

    return NextResponse.json({ success: true, data: created, message: 'Book created successfully' }, { status: 201 });
  } catch (error) {
    console.error('API /book POST error:', error);
    const status = error?.name === 'ValidationError' || error?.name === 'CastError' ? 400 : 500;
    return NextResponse.json({ success: false, message: error.message || 'Failed to create book' }, { status });
  }
}
