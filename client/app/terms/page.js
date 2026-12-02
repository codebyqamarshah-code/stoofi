import Link from 'next/link';

export const metadata = {
  title: 'Terms of Service | Stoofi ERP',
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 py-12 px-4">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-xs p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h1 className="text-2xl font-black text-slate-950">Terms of Service</h1>
          <Link href="/checkout" className="text-sm font-semibold text-[#084A86] hover:underline">
            Back to Checkout
          </Link>
        </div>
        <div className="space-y-4 text-sm text-slate-600 leading-relaxed">
          <p>
            By subscribing to or using Stoofi ERP, you agree to maintain accurate institutional, faculty, and student records and to protect account credentials from unauthorized access.
          </p>
          <p>
            Subscription fees are billed according to the selected billing cycle and active student quota. Trial accounts include full feature access for the stated trial window before requiring activation.
          </p>
          <p>
            You retain full ownership of your institution&apos;s data. Automated backups and cloud synchronization are provided to keep records reliable and accessible.
          </p>
        </div>
      </div>
    </div>
  );
}
