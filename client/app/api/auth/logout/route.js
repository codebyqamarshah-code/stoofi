import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function clearSessionResponse() {
  const res = NextResponse.json({ success: true, message: 'Logged out successfully' });
  res.cookies.set('token', '', { path: '/', maxAge: 0 });
  return res;
}

export async function GET() {
  return clearSessionResponse();
}

export async function POST() {
  return clearSessionResponse();
}
