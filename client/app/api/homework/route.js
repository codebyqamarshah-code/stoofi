import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Homework, Student, User } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';
import { verifyToken } from '@/lib/jwt-secret';

export const dynamic = 'force-dynamic';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB safe limit for MongoDB BSON doc storage
const ALLOWED_EXTENSIONS = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'txt', 'csv', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'zip'
]);

const escapeRegex = (val) => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function getOptionalSessionUser(req) {
  try {
    let token = null;
    const authHeader = req.headers?.get('authorization') || req.headers?.get('Authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    }
    if (!token && req.cookies && typeof req.cookies.get === 'function') {
      token = req.cookies.get('token')?.value;
    }
    if (!token || token === 'null' || token === 'undefined' || token.startsWith('mock_')) {
      return null;
    }
    const decoded = verifyToken(token);
    if (!decoded?.id) return null;
    return await User.findById(decoded.id).select('-password').lean();
  } catch {
    return null;
  }
}

export async function GET(req) {
  try {
    await connectDB();
    const sessionUser = await getOptionalSessionUser(req);
    const { searchParams } = new URL(req.url);
    const className = searchParams.get('className') || searchParams.get('class');
    const section = searchParams.get('section');
    const subject = searchParams.get('subject');

    const filter = {};

    // Enforce Student class/section restriction when logged in as a Student
    if (sessionUser?.role === 'Student') {
      let studentRecord = await Student.findOne({
        $or: [
          ...(sessionUser.referenceId ? [{ _id: sessionUser.referenceId }] : []),
          { user: sessionUser._id }
        ]
      }).select('className section').lean();

      if (!studentRecord && (sessionUser.email || sessionUser.username)) {
        studentRecord = await Student.findOne({
          $or: [
            ...(sessionUser.email ? [{ email: sessionUser.email }] : []),
            ...(sessionUser.username ? [{ admissionNo: sessionUser.username }, { rollNo: sessionUser.username }] : [])
          ]
        }).select('className section').lean();
      }

      const rawClass = String(studentRecord?.className || sessionUser.className || '').trim();
      const rawSec = String(studentRecord?.section || sessionUser.section || '').trim();

      if (rawClass) {
        const cleanClass = rawClass.replace(/^Class\s+/i, '').trim();
        const escapedCls = escapeRegex(cleanClass);
        filter.className = { $regex: `^(Class\\s+)?${escapedCls}$`, $options: 'i' };
      }
      if (rawSec) {
        const cleanSec = rawSec.replace(/^Section\s+/i, '').trim();
        const escapedSec = escapeRegex(cleanSec);
        filter.section = { $regex: `^(All|Section\\s+)?${escapedSec}$|^All$`, $options: 'i' };
      }
    } else {
      if (className && className !== 'All Classes' && className !== 'All') {
        const cleanClass = className.replace(/^Class\s+/i, '').trim();
        filter.className = { $regex: escapeRegex(cleanClass), $options: 'i' };
      }
      if (section && section !== 'All Sections' && section !== 'All') {
        const cleanSec = section.replace(/^Section\s+/i, '').trim();
        filter.section = { $in: [cleanSec, 'All', 'all'] };
      }
    }

    if (subject && subject !== 'All Subjects' && subject !== 'All') {
      filter.subject = { $regex: escapeRegex(subject.trim()), $options: 'i' };
    }

    const homeworks = await Homework.find(filter)
      .select('-fileData')
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      data: homeworks || []
    });
  } catch (err) {
    console.error('API /homework GET error:', err);
    return NextResponse.json({ success: false, message: err.message || 'Failed to fetch homework' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await connectDB();
    const { user, error } = await authenticateRequest(req, {
      allowedRoles: ['Super Admin', 'Admin', 'Teacher']
    });
    if (error) return error;

    let payload = {};
    let fileMeta = {
      fileData: '',
      fileName: '',
      fileMimeType: '',
      fileSize: 0
    };

    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      payload.title = form.get('title')?.toString().trim() || '';
      payload.className = form.get('className')?.toString().trim() || '';
      payload.section = form.get('section')?.toString().trim() || 'All';
      payload.subject = form.get('subject')?.toString().trim() || '';
      payload.homeworkDate = form.get('homeworkDate')?.toString() || '';
      payload.submissionDate = form.get('submissionDate')?.toString() || '';
      payload.marks = form.get('marks')?.toString() || '0';
      payload.description = form.get('description')?.toString().trim() || '';

      const uploaded = form.get('file');
      if (uploaded && typeof uploaded !== 'string' && typeof uploaded.arrayBuffer === 'function' && uploaded.size > 0) {
        if (uploaded.size > MAX_FILE_SIZE_BYTES) {
          return NextResponse.json(
            {
              success: false,
              message: `Attached file (${(uploaded.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 10 MB upload limit.`
            },
            { status: 400 }
          );
        }

        const originalName = String(uploaded.name || 'attachment').trim();
        const ext = originalName.includes('.') ? originalName.split('.').pop().toLowerCase() : '';
        if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
          return NextResponse.json(
            {
              success: false,
              message: `Unsupported file type ".${ext}". Allowed: PDF, Word, Excel, PowerPoint, Text, Images, or ZIP.`
            },
            { status: 400 }
          );
        }

        const arrayBuffer = await uploaded.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const mimeType = uploaded.type || 'application/octet-stream';
        fileMeta = {
          fileData: `data:${mimeType};base64,${buffer.toString('base64')}`,
          fileName: originalName,
          fileMimeType: mimeType,
          fileSize: uploaded.size
        };
      }
    } else {
      payload = await req.json();
      if (payload.fileData && typeof payload.fileData === 'string') {
        fileMeta.fileData = payload.fileData;
        fileMeta.fileName = payload.fileName || 'homework-attachment';
        fileMeta.fileMimeType = payload.fileMimeType || 'application/octet-stream';
        fileMeta.fileSize = Number(payload.fileSize) || 0;
      }
    }

    if (!payload.className || !payload.subject || !payload.description) {
      return NextResponse.json(
        { success: false, message: 'Class, Subject, and Description are required.' },
        { status: 400 }
      );
    }

    const created = await Homework.create({
      title: String(payload.title || '').trim(),
      className: String(payload.className).trim(),
      section: String(payload.section || 'All').trim(),
      subject: String(payload.subject).trim(),
      homeworkDate: payload.homeworkDate ? new Date(payload.homeworkDate) : new Date(),
      submissionDate: payload.submissionDate ? new Date(payload.submissionDate) : null,
      marks: Math.max(0, Number(payload.marks) || 0),
      file: '',
      fileData: fileMeta.fileData,
      fileName: fileMeta.fileName,
      fileMimeType: fileMeta.fileMimeType,
      fileSize: fileMeta.fileSize,
      description: String(payload.description).trim(),
      createdBy: user._id,
      completedBy: [],
      evaluations: []
    });

    if (fileMeta.fileData) {
      created.file = `/api/homework/${created._id}/file`;
      await created.save();
    }

    const responseDoc = created.toObject();
    delete responseDoc.fileData;

    return NextResponse.json({
      success: true,
      data: responseDoc,
      message: 'Homework assigned successfully'
    }, { status: 201 });
  } catch (err) {
    console.error('API /homework POST error:', err);
    return NextResponse.json({ success: false, message: err.message || 'Failed to assign homework' }, { status: 500 });
  }
}
