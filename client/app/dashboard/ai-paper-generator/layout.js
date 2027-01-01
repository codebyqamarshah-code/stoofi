import { cookies } from 'next/headers';
import Link from 'next/link';
import { connectDB } from '@/lib/db';
import { User } from '@/lib/models';
import { verifyToken } from '@/lib/jwt-secret';
import { AI_PAPER_ALLOWED_ROLES } from '@/lib/aiPaperAuth';
import { getDefaultHomeRoute } from '@/lib/routeProtection';

export const dynamic = 'force-dynamic';

export default async function AiPaperGeneratorServerLayout({ children }) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;

    if (
      token &&
      token !== 'null' &&
      token !== 'undefined' &&
      !token.startsWith('mock_')
    ) {
      const decoded = verifyToken(token);
      if (decoded?.id) {
        await connectDB();
        const dbUser = await User.findById(decoded.id).select('role').lean();
        if (dbUser && !AI_PAPER_ALLOWED_ROLES.includes(dbUser.role)) {
          return (
            <div className="max-w-lg mx-auto my-16 bg-white border border-rose-200 rounded-2xl p-8 text-center shadow-sm space-y-4">
              <div className="mx-auto h-14 w-14 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-7 w-7"
                  aria-hidden="true"
                >
                  <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                </svg>
              </div>
              <h2 className="text-xl font-black text-zinc-950">403 — Access Denied</h2>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Your role (<strong>{dbUser.role}</strong>) is strictly prohibited from accessing the{' '}
                <strong>AI Paper Generator</strong> module.
              </p>
              <Link
                href={getDefaultHomeRoute(dbUser.role)}
                className="inline-flex items-center justify-center bg-[#084A86] text-white text-xs font-bold px-5 h-9 rounded-xl"
              >
                Return to Authorized Dashboard
              </Link>
            </div>
          );
        }
      }
    }
  } catch {
    // Token validation fallback is handled by DashboardLayout and API-level authorizeAiPaperRequest
  }

  return children;
}
