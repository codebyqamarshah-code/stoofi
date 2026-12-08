'use client';
import FeesReportShell from '@/components/fees/FeesReportShell';

export default function FeesFineReportPage() {
  return (
    <FeesReportShell
      defaultReport="fine"
      pageTitle="Late Fees & Fines Report"
      pageSubtitle="Issued invoices containing applicable late payment fines and surcharge adjustments."
    />
  );
}
