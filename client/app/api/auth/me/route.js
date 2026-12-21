import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { User, Student, Staff } from '@/lib/models';
import { verifyToken } from '@/lib/jwt-secret';
import { applyUserProfileUpdate, evaluateUserAccess } from '@/lib/authHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
};

function extractToken(req) {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.split(' ')[1]?.trim();
    if (t && t !== 'null' && t !== 'undefined') return t;
  }
  if (req.cookies && typeof req.cookies.get === 'function') {
    const c = req.cookies.get('token')?.value;
    if (c && c !== 'null' && c !== 'undefined') return c;
  }
  return null;
}

export async function GET(req) {
  try {
    await connectDB();

    const token = extractToken(req);
    if (!token || token.startsWith('mock_')) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized. No token provided.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch (_) {
      return NextResponse.json(
        { success: false, message: 'Session expired or invalid token.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return NextResponse.json(
        {
          success: false,
          isDeleted: true,
          isAccessDenied: true,
          message: 'Your account has been deleted or no longer exists.'
        },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    let linkedRecord = null;
    if (user.role === 'Student') {
      const stuOr = [{ user: user._id }];
      if (user.referenceId) stuOr.push({ _id: user.referenceId });
      if (user.admissionNo) stuOr.push({ admissionNo: user.admissionNo });

      linkedRecord = await Student.findOne({ $or: stuOr })
        .select('_id admissionNo rollNo className section status loginEnabled subjects')
        .lean();

      if (!linkedRecord) {
        return NextResponse.json(
          {
            success: false,
            isDeleted: true,
            isAccessDenied: true,
            message: 'Your student account has been deleted by the administrator.'
          },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }
    } else if (['Teacher', 'Staff', 'Admin'].includes(user.role) && user.email) {
      linkedRecord = await Staff.findOne({ email: user.email.toLowerCase() })
        .select('_id status loginEnabled')
        .lean();
    }

    const accessCheck = evaluateUserAccess(user, linkedRecord);
    if (!accessCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          isAccessDenied: true,
          isPendingApproval: accessCheck.isPendingApproval,
          isRejected: accessCheck.isRejected,
          message: accessCheck.message
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const userObj = user.toObject ? user.toObject() : { ...user._doc };
    userObj.canDelete = userObj.email?.toLowerCase() !== 'pakroyalcollege@gmail.com' && userObj.canDelete !== false;
    if (linkedRecord && user.role === 'Student') {
      userObj.referenceId = linkedRecord._id;
      userObj.admissionNo = linkedRecord.admissionNo || userObj.admissionNo || '';
      userObj.rollNo = linkedRecord.rollNo || userObj.rollNo || '';
      userObj.className = linkedRecord.className || userObj.className || '';
      userObj.section = linkedRecord.section || userObj.section || '';
    }

    return NextResponse.json(
      { success: true, data: userObj },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('API /auth/me GET error:', error);
    const isDbTransient =
      error?.message?.includes('SSL') ||
      error?.message?.includes('tlsv1 alert') ||
      error?.message?.includes('Mongo') ||
      error?.message?.includes('ServerSelectionError') ||
      error?.message?.includes('ECONNRESET') ||
      error?.message?.includes('ETIMEDOUT') ||
      error?.name === 'MongooseServerSelectionError';

    if (isDbTransient) {
      return NextResponse.json(
        {
          success: false,
          isMaintenance: true,
          message: 'Database is currently performing a brief cloud synchronization.'
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: false, message: error.message || 'Unauthorized' },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PUT(req) {
  try {
    await connectDB();
    const token = extractToken(req);
    if (!token || token.startsWith('mock_')) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized. No token provided.' },
        { status: 401 }
      );
    }

    const decoded = verifyToken(token);
    const body = await req.json();

    const userObj = await applyUserProfileUpdate(decoded.id, body);
    if (!userObj) {
      return NextResponse.json({ success: false, message: 'User not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: 'Profile updated successfully',
      data: userObj
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || 'Update failed' },
      { status: 500 }
    );
  }
}
