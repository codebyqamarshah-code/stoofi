import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Subscription, User } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    await connectDB();
    const body = await req.json();
    const { schoolName, adminName, adminEmail, phone, studentCount } = body;
    const plan = body.planKey || body.plan || 'Professional';

    if (!adminEmail || !String(adminEmail).includes('@')) {
      return NextResponse.json({ success: false, message: 'Please provide a valid admin email address.' }, { status: 400 });
    }

    const cleanEmail = String(adminEmail).trim().toLowerCase();
    let user = await User.findOne({ email: cleanEmail });
    if (!user) {
      const randomPass = crypto.randomBytes(6).toString('hex') + 'A1!';
      user = await User.create({
        fullName: adminName || 'Admin',
        username: cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9]/g, '') + Math.floor(100 + Math.random() * 900),
        email: cleanEmail,
        password: randomPass,
        role: 'Admin',
        schoolName: schoolName || 'My School',
        phone: phone || ''
      });
    }

    const startDate = new Date();
    const endDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const subscription = await Subscription.findOneAndUpdate(
      { adminEmail: cleanEmail },
      {
        $set: {
          userId: user._id,
          schoolName: schoolName || user.schoolName || 'My School',
          adminEmail: cleanEmail,
          plan,
          status: 'trial',
          studentQuota: Number(studentCount) || 200,
          currentPeriodStart: startDate,
          currentPeriodEnd: endDate
        }
      },
      { upsert: true, new: true }
    );

    await User.findByIdAndUpdate(user._id, {
      $set: {
        subscription: { plan: 'Free Trial', status: 'Active', startDate, endDate }
      }
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      subscription,
      message: '1-Month Free Trial activated successfully.'
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || 'Failed to start free trial.' }, { status: 500 });
  }
}
