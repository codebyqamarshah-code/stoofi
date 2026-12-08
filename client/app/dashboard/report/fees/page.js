'use client';
import FeesReportShell from '@/components/fees/FeesReportShell';

export default function FeesReportHubPage() {
  return (
    <FeesReportShell
      defaultReport="overview"
      pageTitle="Fees & Financial Reports Center"
      pageSubtitle="Comprehensive real-time audit across collections, program/class breakdowns, defaulters, waivers, late fines, bank deposits, and carry forwards."
    />
  );
}
