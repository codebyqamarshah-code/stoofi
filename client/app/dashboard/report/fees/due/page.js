'use client';
import FeesReportShell from '@/components/fees/FeesReportShell';

export default function FeesDueDefaultersPage() {
  return (
    <FeesReportShell
      defaultReport="due"
      pageTitle="Due & Overdue Defaulters Report"
      pageSubtitle="Students carrying unpaid, partial, or overdue invoice balances."
    />
  );
}
