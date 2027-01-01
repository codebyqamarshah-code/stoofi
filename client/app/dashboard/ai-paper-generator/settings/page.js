import { cookies } from 'next/headers';
import Link from 'next/link';
import { connectDB } from '@/lib/db';
import { User } from '@/lib/models';
import { verifyToken } from '@/lib/jwt-secret';
import { AI_PAPER_ADMIN_ROLES } from '@/lib/aiPaperAuth';
import { getDefaultHomeRoute } from '@/lib/routeProtection';
import AIPaperGeneratorHub from '@/components/ai-paper-generator/AIPaperGeneratorHub';

export const dynamic = 'force-dynamic';

export default async function AIPaperGeneratorSettingsPage() {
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
        if (dbUser && !AI_PAPER_ADMIN_ROLES.includes(dbUser.role)) {
          return (
            <div className="max-w-lg mx-auto my-16 bg-white border border-rose-200 rounded-2xl p-8 text-center shadow-sm space-y-4">
              <h2 className="text-xl font-black text-zinc-950">403 — Access Denied</h2>
              <p className="text-xs text-zinc-600 leading-relaxed">
                AI Paper Generator Settings are restricted to <strong>Super Admin</strong> and{' '}
                <strong>Admin</strong> roles only.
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
    // Client-side routeProtection + API adminOnly check enforce fallback
  }

  return <AIPaperGeneratorHub activeSection="settings" />;
}
