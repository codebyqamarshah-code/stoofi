import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { User } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    await connectDB();
    const { email } = await req.json();
    if (!email) {
      return NextResponse.json({ success: false, message: 'Please provide a valid email address.' }, { status: 400 });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ $or: [{ email: cleanEmail }, { username: cleanEmail }] });

    if (!user) {
      return NextResponse.json({
        success: true,
        message: 'If an account exists for this email, a verification code has been sent.'
      });
    }

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    user.resetOtp = otpCode;
    user.resetOtpExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save({ validateBeforeSave: false });

    return NextResponse.json({
      success: true,
      message: 'A 6-digit password reset code has been generated for your account.'
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
