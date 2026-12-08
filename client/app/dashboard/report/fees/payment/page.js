'use client';
import FeesReportShell from '@/components/fees/FeesReportShell';

export default function FeesPaymentReportPage() {
  return (
    <FeesReportShell
      defaultReport="payment"
      pageTitle="Confirmed Fee Payments Report"
      pageSubtitle="Verified payment receipts and historical collections reconciled cleanly without pending deposit inflation."
    />
  );
}
