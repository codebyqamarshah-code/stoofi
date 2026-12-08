'use client';
import FeesReportShell from '@/components/fees/FeesReportShell';

export default function FeesWaiverReportPage() {
  return (
    <FeesReportShell
      defaultReport="discount"
      pageTitle="Discounts, Waivers & Scholarships Report"
      pageSubtitle="Audit of approved fee concessions, merit scholarships, and waivers applied to invoices."
    />
  );
}
