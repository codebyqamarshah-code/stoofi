import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { Homework, Student } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';

export const dynamic = 'force-dynamic';

const normalize = (val) => String(val || '').replace(/^(Class|Section)\s*/i, '').trim().toLowerCase();

export async function GET(req, { params }) {
  try {
    await connectDB();
    const { user, error } = await authenticateRequest(req);
    if (error) return error;

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid homework ID' }, { status: 400 });
    }

    const homework = await Homework.findById(id)
      .select('className section file fileData fileName fileMimeType')
      .lean();

    if (!homework) {
      return NextResponse.json({ success: false, message: 'Homework not found' }, { status: 404 });
    }

    // Verify Student class/section access
    if (user.role === 'Student') {
      const student = await Student.findOne({
        $or: [
          ...(user.referenceId ? [{ _id: user.referenceId }] : []),
          { user: user._id }
        ]
      }).select('className section').lean();

      const stuClass = normalize(student?.className || user.className);
      const stuSection = normalize(student?.section || user.section);
      const hwClass = normalize(homework.className);
      const hwSection = normalize(homework.section);

      if (stuClass && hwClass && stuClass !== hwClass) {
        return NextResponse.json({ success: false, message: 'Access denied for this class homework.' }, { status: 403 });
      }
      if (stuSection && hwSection && hwSection !== 'all' && stuSection !== hwSection) {
        return NextResponse.json({ success: false, message: 'Access denied for this section homework.' }, { status: 403 });
      }
    }

    if (homework.fileData && typeof homework.fileData === 'string') {
      const match = homework.fileData.match(/^data:([^;]+);base64,(.*)$/);
      const mimeType = match ? match[1] : (homework.fileMimeType || 'application/octet-stream');
      const base64Body = match ? match[2] : homework.fileData;
      const buffer = Buffer.from(base64Body, 'base64');
      const safeFilename = String(homework.fileName || 'homework-attachment').replace(/["\r\n]/g, '_');

      return new Response(buffer, {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `inline; filename="${safeFilename}"`,
          'Content-Length': String(buffer.length),
          'Cache-Control': 'private, max-age=3600'
        }
      });
    }

    if (homework.file && (homework.file.startsWith('http://') || homework.file.startsWith('https://'))) {
      return NextResponse.redirect(homework.file, { status: 302 });
    }

    return NextResponse.json({ success: false, message: 'No attachment found for this homework.' }, { status: 404 });
  } catch (err) {
    console.error('API /homework/[id]/file GET error:', err);
    return NextResponse.json({ success: false, message: err.message || 'Failed to retrieve file' }, { status: 500 });
  }
}
