import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { User } from '@/lib/models';
import { verifyToken } from '@/lib/jwt-secret';
import { applyUserProfileUpdate, evaluateUserAccess } from '@/lib/authHelpers';

export async function GET(req) {
  try {
    await connectDB();

    const authHeader = req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized. No token provided.' },
        { status: 401 }
      );
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);

    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return NextResponse.json(
        { success: false, message: 'User not found.' },
        { status: 404 }
      );
    }

    const accessCheck = evaluateUserAccess(user);
    if (!accessCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          isAccessDenied: true,
          isPendingApproval: accessCheck.isPendingApproval,
          isRejected: accessCheck.isRejected,
          message: accessCheck.message
        },
        { status: 403 }
      );
    }

    const userObj = user.toObject ? user.toObject() : { ...user._doc };
    userObj.canDelete = userObj.email?.toLowerCase() !== 'pakroyalcollege@gmail.com' && userObj.canDelete !== false;

    return NextResponse.json({
      success: true,
      data: userObj
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || 'Unauthorized' },
      { status: 401 }
    );
  }
}

export async function PUT(req) {
  try {
    await connectDB();
    const authHeader = req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized. No token provided.' },
        { status: 401 }
      );
    }

    const token = authHeader.split(' ')[1];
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
