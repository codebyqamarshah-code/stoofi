import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { DigitalTextbook } from '@/lib/models';
import {
  authorizeAiPaperRequest,
  getModuleSettings,
  getTeacherAcademicScope,
  isSubjectOrClassAllowedForTeacher
} from '@/lib/aiPaperAuth';
import { retrieveTextbookPdf } from '@/lib/storageAdapter';

export const dynamic = 'force-dynamic';

export async function GET(req, { params }) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: 'Invalid textbook ID.' }, { status: 400 });
    }

    const textbook = await DigitalTextbook.findById(id).lean();
    if (!textbook) {
      return NextResponse.json({ success: false, message: 'Digital textbook not found.' }, { status: 404 });
    }

    if (user.role === 'Teacher') {
      const [settings, scope] = await Promise.all([
        getModuleSettings(),
        getTeacherAcademicScope(user)
      ]);
      if (
        settings.enforceTeacherSubjectAssignment &&
        scope.isRestricted &&
        String(textbook.uploadedBy) !== String(user._id) &&
        !isSubjectOrClassAllowedForTeacher(
          scope,
          { className: textbook.className, subject: textbook.subject },
          true
        )
      ) {
        return NextResponse.json(
          { success: false, message: 'Access denied for this textbook subject/class.' },
          { status: 403 }
        );
      }
    }

    const pdfBuffer = await retrieveTextbookPdf(textbook);
    const { searchParams } = new URL(req.url);
    const asDownload = searchParams.get('download') === '1' || searchParams.get('download') === 'true';

    const safeFileName = String(textbook.fileName || `${textbook.title || 'textbook'}.pdf`)
      .replace(/["\r\n]/g, '')
      .trim();

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Length': String(pdfBuffer.length),
        'Content-Disposition': `${asDownload ? 'attachment' : 'inline'}; filename="${encodeURIComponent(safeFileName)}"`,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/textbooks/[id]/file error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to retrieve textbook PDF file.' },
      { status: 500 }
    );
  }
}
