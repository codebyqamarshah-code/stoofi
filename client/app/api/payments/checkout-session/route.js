import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Payment, User } from '@/lib/models';

export const dynamic = 'force-dynamic';

const PLAN_RATES = { starter: 15, professional: 12, enterprise: 10 };
const PLAN_MIN = { starter: 50, professional: 100, enterprise: 200 };
const PLAN_NAMES = { starter: 'Starter', professional: 'Professional', enterprise: 'Enterprise' };

export async function POST(req) {
  try {
    await connectDB();
    const body = await req.json();
    const { schoolName, adminName, adminEmail, phone, billingCycle, studentCount } = body;
    const rawPlan = body.planKey || body.plan || 'starter';

    if (!adminEmail || !String(adminEmail).includes('@')) {
      return NextResponse.json({ success: false, message: 'Please provide a valid admin email address.' }, { status: 400 });
    }
    if (!schoolName || String(schoolName).trim().length < 2) {
      return NextResponse.json({ success: false, message: 'Please provide your school name.' }, { status: 400 });
    }
    if (!adminName || String(adminName).trim().length < 2) {
      return NextResponse.json({ success: false, message: 'Please provide the administrator full name.' }, { status: 400 });
    }

    const cleanEmail = String(adminEmail).trim().toLowerCase();
    const cleanPlan = String(rawPlan).toLowerCase();
    const rate = PLAN_RATES[cleanPlan] || PLAN_RATES.starter;
    const minStudents = PLAN_MIN[cleanPlan] || 50;
    const count = Math.max(minStudents, Math.max(1, parseInt(studentCount, 10) || minStudents));
    const cycle = String(billingCycle || 'monthly').toLowerCase() === 'yearly' ? 'yearly' : 'monthly';
    const monthlyEquivalent = count * rate;
    const finalAmount = cycle === 'yearly' ? monthlyEquivalent * 10 : monthlyEquivalent;
    const planDisplay = PLAN_NAMES[cleanPlan] || 'Starter';

    let user = await User.findOne({ email: cleanEmail });
    if (!user) {
      const randomPass = crypto.randomBytes(6).toString('hex') + 'A1!';
      user = await User.create({
        fullName: String(adminName).trim(),
        username: cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9]/g, '') + Math.floor(100 + Math.random() * 900),
        email: cleanEmail,
        password: randomPass,
        role: 'Admin',
        schoolName: String(schoolName).trim(),
        phone: String(phone || '').trim()
      });
    }

    const orderId = `STOOFI-ORD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const origin = req.headers.get('origin') || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
    const redirectUrl = `${origin}/payment/success`;
    const cancelUrl = `${origin}/payment/cancel`;

    const env = process.env.SAFEPAY_ENVIRONMENT || 'sandbox';
    const publicKey = process.env.SAFEPAY_PUBLIC_KEY;
    const secretKey = process.env.SAFEPAY_SECRET_KEY;

    let trackerToken = `track_sandbox_${crypto.randomBytes(16).toString('hex')}`;
    if (publicKey && secretKey) {
      try {
        const apiBase = env === 'production' ? 'https://api.getsafepay.com' : 'https://sandbox.api.getsafepay.com';
        const resp = await fetch(`${apiBase}/order/v1/init`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-SFPY-MERCHANT-SECRET': secretKey },
          body: JSON.stringify({ client: publicKey, amount: finalAmount, currency: 'PKR', environment: env })
        });
        const json = await resp.json().catch(() => null);
        trackerToken = json?.data?.token || json?.token || trackerToken;
      } catch (_) {}
    }

    const checkoutUrl = publicKey && secretKey
      ? `${env === 'production' ? 'https://www.getsafepay.com/components' : 'https://sandbox.api.getsafepay.com/components'}?${new URLSearchParams({
          env,
          beacon: trackerToken,
          token: trackerToken,
          source: 'custom',
          order_id: orderId,
          redirect_url: redirectUrl,
          cancel_url: cancelUrl
        }).toString()}`
      : `${redirectUrl}?${new URLSearchParams({
          order_id: orderId,
          tracker: trackerToken,
          plan: planDisplay,
          amount: String(finalAmount)
        }).toString()}`;

    const payment = await Payment.create({
      userId: user._id,
      schoolName: String(schoolName).trim(),
      adminName: String(adminName).trim(),
      adminEmail: cleanEmail,
      phone: String(phone || '').trim(),
      provider: 'Safepay',
      providerTransactionId: trackerToken,
      providerReference: orderId,
      plan: planDisplay,
      billingCycle: cycle,
      studentCount: count,
      amount: finalAmount,
      currency: 'PKR',
      status: 'pending'
    });

    return NextResponse.json({
      success: true,
      orderId,
      token: trackerToken,
      checkoutUrl,
      paymentId: payment._id,
      pricing: { plan: planDisplay, billingCycle: cycle, studentCount: count, finalAmount, currency: 'PKR' }
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || 'Failed to initialize payment session.' }, { status: 500 });
  }
}
