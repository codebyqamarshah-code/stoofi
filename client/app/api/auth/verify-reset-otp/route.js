import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { User } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    await connectDB();
    const { email, otp } = await req.json();
    if (!email || !otp) {
      return NextResponse.json({ success: false, message: 'Email and OTP code are required.' }, { status: 400 });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ $or: [{ email: cleanEmail }, { username: cleanEmail }] })
      .select('+resetOtp +resetOtpExpires');

    if (!user || user.resetOtp !== String(otp).trim()) {
      return NextResponse.json({ success: false, message: 'Invalid verification code.' }, { status: 400 });
    }

    if (!user.resetOtpExpires || user.resetOtpExpires < new Date()) {
      return NextResponse.json({ success: false, message: 'This verification code has expired. Please request a new code.' }, { status: 400 });
    }

    user.resetOtpExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save({ validateBeforeSave: false });

    return NextResponse.json({ success: true, message: 'OTP verified successfully.' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
