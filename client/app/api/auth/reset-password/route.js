import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { User, Notification } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    await connectDB();
    const { email, otp, newPassword } = await req.json();
    if (!email || !otp || !newPassword) {
      return NextResponse.json({ success: false, message: 'All fields are required.' }, { status: 400 });
    }
    if (String(newPassword).length < 6) {
      return NextResponse.json({ success: false, message: 'New password must be at least 6 characters long.' }, { status: 400 });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ $or: [{ email: cleanEmail }, { username: cleanEmail }] })
      .select('+password +resetOtp +resetOtpExpires');

    if (!user || user.resetOtp !== String(otp).trim() || !user.resetOtpExpires || user.resetOtpExpires < new Date()) {
      return NextResponse.json({ success: false, message: 'Invalid or expired session. Please request a new code.' }, { status: 400 });
    }

    user.password = newPassword;
    user.resetOtp = undefined;
    user.resetOtpExpires = undefined;
    user.loginAttempts = 0;
    user.lockUntil = undefined;
    await user.save();

    await Notification.create({
      title: 'Security Alert: Password Changed',
      message: `Password was successfully reset for account: ${user.email}.`,
      type: 'System',
      audience: 'Super Admin'
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: 'Password reset successfully. You can now log in with your new password.'
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
