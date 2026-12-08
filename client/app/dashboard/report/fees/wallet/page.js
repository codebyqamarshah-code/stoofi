'use client';
import FeesReportShell from '@/components/fees/FeesReportShell';

export default function FeesWalletReportPage() {
  return (
    <FeesReportShell
      defaultReport="wallet"
      pageTitle="Student Wallet & Advance Credit Report"
      pageSubtitle="Advance payments, wallet credits, and approved refund transactions."
    />
  );
}
