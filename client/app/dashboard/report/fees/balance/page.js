'use client';
import FeesReportShell from '@/components/fees/FeesReportShell';

export default function FeesBalanceReportPage() {
  return (
    <FeesReportShell
      defaultReport="balance"
      pageTitle="Student Fees Balance Report"
      pageSubtitle="Total net billed, confirmed paid, discounts applied, and current outstanding balance per student."
    />
  );
}
