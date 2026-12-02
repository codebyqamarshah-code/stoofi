import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { applyUserProfileUpdate } from '@/lib/authHelpers';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const auth = await authenticateRequest(req);
  if (auth.error) return auth.error;
  return NextResponse.json({ success: true, data: auth.user });
}

export async function PUT(req) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    await connectDB();
    const body = await req.json();
    const updatedUser = await applyUserProfileUpdate(auth.user._id, body);
    if (!updatedUser) {
      return NextResponse.json({ success: false, message: 'User not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: 'Profile updated successfully',
      data: updatedUser
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || 'Update failed' },
      { status: 500 }
    );
  }
}
