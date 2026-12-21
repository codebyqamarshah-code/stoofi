import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Student, StudentEnrollment, User } from '@/lib/models';
import { authenticateRequest } from '@/lib/authGuard';

export async function POST(req) {
  try {
    await connectDB();

    // Server-side authentication and deletion restriction guard
    const { user, error } = await authenticateRequest(req, {
      requireCanDelete: true,
      allowedRoles: ['Super Admin', 'Admin']
    });
    if (error) return error;

    const body = await req.json().catch(() => ({}));
    const rawIds = body?.ids || body?.studentIds || body;
    const ids = Array.isArray(rawIds) ? rawIds : [];
    if (!ids.length) {
      return NextResponse.json({ success: false, message: 'No student IDs provided for deletion.' }, { status: 400 });
    }

    const targets = await Student.find({ _id: { $in: ids } }).select('_id user admissionNo').lean();
    const targetIds = targets.map((t) => t._id);
    const linkedUserIds = targets.map((t) => t.user).filter(Boolean);
    const admNos = targets.map((t) => t.admissionNo).filter(Boolean);
    const admLower = admNos.map((a) => String(a).toLowerCase());

    const result = await Student.deleteMany({ _id: { $in: ids } });

    if (targetIds.length > 0) {
      const userOr = [{ referenceId: { $in: targetIds } }];
      if (linkedUserIds.length > 0) userOr.push({ _id: { $in: linkedUserIds } });
      if (admNos.length > 0) {
        userOr.push({ admissionNo: { $in: admNos } });
        userOr.push({ username: { $in: admLower } });
      }
      await User.deleteMany({ role: 'Student', $or: userOr }).catch(() => null);
      await StudentEnrollment.deleteMany({ studentId: { $in: targetIds } }).catch(() => null);
    }

    return NextResponse.json({
      success: true,
      message: `Successfully deleted ${result.deletedCount} student(s) and revoked their login access.`,
      deletedCount: result.deletedCount
    });
  } catch (error) {
    console.error('API /student/bulk-delete POST error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
