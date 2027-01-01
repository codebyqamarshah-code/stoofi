import { NextResponse } from 'next/server';
import { evaluateEdgeAiPaperAccess } from './lib/edgeRbac.js';

export async function middleware(request) {
  const pathname = request.nextUrl.pathname;
  const searchParams = request.nextUrl.searchParams;
  const authHeader = request.headers.get('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookieToken = request.cookies.get('token')?.value || '';
  const token = bearerToken || cookieToken;

  const isValidTokenCandidate =
    token &&
    token !== 'none' &&
    token !== 'null' &&
    token !== 'undefined' &&
    !token.startsWith('mock_');

  // If user visits /login directly and already has a valid token cookie, redirect to /dashboard
  if (pathname === '/login') {
    const hasRedirectOrExpired = searchParams.has('redirect') || searchParams.has('expired');
    if (isValidTokenCandidate && !hasRedirectOrExpired) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  // Server-side 403 enforcement for AI Paper Generator pages when an unauthorized role token is present
  const edgeDecision = await evaluateEdgeAiPaperAccess({ pathname, token });
  if (!edgeDecision.allowed) {
    return new NextResponse(
      JSON.stringify({
        success: false,
        statusCode: 403,
        message: edgeDecision.message
      }),
      {
        status: 403,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard', '/dashboard/:path*', '/login'],
};
