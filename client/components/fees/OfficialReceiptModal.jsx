'use client';

import React, { useState } from 'react';
import { Printer, Download, X, ReceiptText, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDateDMY } from '@/lib/utils';
import { numberToWordsPKR } from '@/components/fees/ThreeCopyFeeSlipModal';
import { jsPDF } from 'jspdf';

export default function OfficialReceiptModal({
  isOpen,
  onClose,
  receiptData,
  schoolSetting
}) {
  const [downloading, setDownloading] = useState(false);

  if (!isOpen || !receiptData) return null;

  const isVoided = receiptData.status === 'Voided' || receiptData.isReversed;
  const receiptNo = receiptData.receiptNo || 'REC-OFFICIAL';
  const studentName = receiptData.studentName || receiptData.student || 'Student';
  const fatherName = receiptData.fatherName || '—';
  const admissionNo = receiptData.admissionNo || 'N/A';
  const programName = receiptData.programName || receiptData.className || '—';
  const sessionName = receiptData.sessionName || '—';
  const invoiceNo = receiptData.invoiceNo || receiptData.challanNo || 'Advance / Multiple';
  const receivedAmount = Number(receiptData.receivedAmount ?? receiptData.netAmount ?? receiptData.amount ?? 0);
  const remainingBalance = Number(receiptData.remainingInvoiceBalance ?? 0);
  const paymentMethod = receiptData.paymentMethod || 'Cash';
  const transactionRef = receiptData.transactionRef || '';
  const paymentDateStr = formatDateDMY(receiptData.paymentDate || receiptData.date || receiptData.createdAt || new Date());
  const receivedBy = receiptData.receivedBy || receiptData.collectedByName || 'Cashier';
  const feeDetails = Array.isArray(receiptData.feeDetails) && receiptData.feeDetails.length > 0
    ? receiptData.feeDetails
    : [{ head: invoiceNo ? `Fee Payment (${invoiceNo})` : 'Tuition & Academic Fees', amount: receivedAmount }];

  const instituteName = schoolSetting?.schoolName || receiptData.instituteName || 'Pak Royal College Sharaqpur';
  const instituteAddress = schoolSetting?.address || 'Main Campus';
  const institutePhone = schoolSetting?.phone || '';
  const instituteEmail = schoolSetting?.email || '';
  const currency = schoolSetting?.currencySymbol || 'Rs.';
  const amountWords = numberToWordsPKR(receivedAmount);

  const handlePrint = () => {
    const el = document.getElementById('official-fee-receipt-printable');
    if (!el) {
      window.print();
      return;
    }
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Official Receipt - ${receiptNo}</title>
          <script src="https://cdn.tailwindcss.com"></script>
          <style>
            @page { size: A5 landscape; margin: 8mm; }
            body { margin: 0; padding: 12px; font-family: Arial, Helvetica, sans-serif; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          </style>
        </head>
        <body>${el.innerHTML}</body>
        <script>
          window.onload = function() { setTimeout(function() { window.focus(); window.print(); }, 350); };
        </script>
      </html>
    `);
    win.document.close();
  };

  const handleDownloadPdf = () => {
    try {
      setDownloading(true);
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
      const w = 148;
      let y = 14;

      doc.setFillColor(8, 74, 134);
      doc.rect(0, 0, w, 24, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text(String(instituteName).toUpperCase(), w / 2, 10, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(`${instituteAddress}${institutePhone ? ` | Tel: ${institutePhone}` : ''}`, w / 2, 16, { align: 'center' });
      doc.text('OFFICIAL FEE PAYMENT RECEIPT (CONFIRMED)', w / 2, 21, { align: 'center' });

      y = 32;
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(`Receipt No: ${receiptNo}`, 10, y);
      doc.text(`Date: ${paymentDateStr}`, w - 10, y, { align: 'right' });
      y += 6;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Student: ${studentName} (${admissionNo})`, 10, y);
      y += 5;
      doc.text(`Father: ${fatherName}`, 10, y);
      doc.text(`Program: ${programName}`, w - 10, y, { align: 'right' });
      y += 5;
      doc.text(`Session: ${sessionName}`, 10, y);
      doc.text(`Invoice Ref: ${invoiceNo}`, w - 10, y, { align: 'right' });
      y += 8;

      doc.setFillColor(244, 244, 245);
      doc.rect(10, y - 4, w - 20, 7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.text('Fee Particular', 12, y);
      doc.text('Amount', w - 12, y, { align: 'right' });
      y += 6;

      doc.setFont('helvetica', 'normal');
      feeDetails.slice(0, 8).forEach((item) => {
        doc.text(String(item.head || 'Fee Head').slice(0, 48), 12, y);
        doc.text(`${currency} ${Number(item.amount || 0).toLocaleString()}`, w - 12, y, { align: 'right' });
        y += 5;
      });

      y += 3;
      doc.line(10, y, w - 10, y);
      y += 6;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('Total Received (Confirmed):', 12, y);
      doc.text(`${currency} ${receivedAmount.toLocaleString()}`, w - 12, y, { align: 'right' });
      y += 6;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(`Payment Method: ${paymentMethod}${transactionRef ? ` (Ref: ${transactionRef})` : ''}`, 12, y);
      y += 5;
      doc.text(`Remaining Invoice Balance: ${currency} ${remainingBalance.toLocaleString()}`, 12, y);
      y += 5;
      doc.setFont('helvetica', 'bold');
      doc.text(`In Words: ${amountWords}`, 12, y, { maxWidth: w - 24 });
      y += 14;

      doc.setFont('helvetica', 'normal');
      doc.text(`Received By: ${receivedBy}`, 12, y);
      doc.text('Authorized Stamp & Signature', w - 12, y, { align: 'right' });

      if (isVoided) {
        doc.setTextColor(220, 38, 38);
        doc.setFontSize(22);
        doc.text('VOIDED / REVERSED', w / 2, 105, { align: 'center' });
      }

      doc.save(`${receiptNo}-${studentName.replace(/\s+/g, '_')}.pdf`);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#084A86] text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <ReceiptText className="h-5 w-5 text-emerald-300" />
            <div>
              <h2 className="text-sm sm:text-base font-bold leading-tight">Official Fee Payment Receipt</h2>
              <p className="text-[11px] text-blue-100">{receiptNo} • Confirmed Payment Proof</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={handlePrint}
              className="bg-white text-[#084A86] hover:bg-blue-50 font-bold text-xs h-8 px-3 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 mr-1.5" /> Print
            </Button>
            <Button
              size="sm"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-8 px-3 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 mr-1.5" /> {downloading ? 'Saving...' : 'PDF'}
            </Button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5 bg-zinc-50">
          <div
            id="official-fee-receipt-printable"
            className="bg-white border-2 border-zinc-900 rounded-xl p-6 text-zinc-950 relative shadow-xs"
          >
            {isVoided && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-rose-50 border border-rose-300 text-rose-700 text-xs font-extrabold text-center uppercase tracking-wider">
                THIS RECEIPT HAS BEEN VOIDED / PAYMENT REVERSED
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b-2 border-zinc-900">
              <div>
                <h3 className="text-lg font-black tracking-tight text-[#084A86] uppercase">{instituteName}</h3>
                <p className="text-[11px] text-zinc-600 mt-0.5">{instituteAddress}</p>
                {(institutePhone || instituteEmail) && (
                  <p className="text-[11px] text-zinc-600">
                    {[institutePhone, instituteEmail].filter(Boolean).join(' • ')}
                  </p>
                )}
              </div>
              <div className="sm:text-right shrink-0">
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                  isVoided
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isVoided ? 'VOIDED RECEIPT' : 'OFFICIAL PAYMENT RECEIPT'}
                </span>
                <div className="text-sm font-black font-mono text-zinc-950 mt-1.5">{receiptNo}</div>
                <div className="text-[11px] text-zinc-500">Payment Date: {paymentDateStr}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4 text-xs border-b border-zinc-200">
              <div>
                <span className="text-zinc-500">Student Name:</span>{' '}
                <strong className="text-zinc-950">{studentName}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Admission No:</span>{' '}
                <strong className="font-mono text-zinc-950">{admissionNo}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Father / Guardian:</span>{' '}
                <strong className="text-zinc-950">{fatherName}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Program / Class:</span>{' '}
                <strong className="text-zinc-950">{programName}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Academic Session:</span>{' '}
                <strong className="text-zinc-950">{sessionName}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Linked Invoice(s):</span>{' '}
                <strong className="font-mono text-[#084A86]">{invoiceNo}</strong>
              </div>
            </div>

            <div className="mt-4 border border-zinc-300 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-zinc-100 text-zinc-700 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="text-left px-3 py-2 border-b border-zinc-300">Particulars / Fee Head</th>
                    <th className="text-right px-3 py-2 border-b border-zinc-300">Invoice / Head Amt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {feeDetails.map((d, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 text-zinc-900">{d.head || 'Fee Particular'}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-zinc-900">
                        {currency} {Number(d.amount || 0).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase text-emerald-700">Confirmed Amount Received</div>
                <div className="text-2xl font-black text-emerald-900 font-mono">
                  {currency} {receivedAmount.toLocaleString()}
                </div>
                <div className="text-[11px] font-semibold text-zinc-700 mt-1">
                  In Words: {amountWords}
                </div>
              </div>
              <div className="sm:text-right text-xs space-y-1">
                <div>
                  <span className="text-zinc-500">Method:</span>{' '}
                  <strong className="text-zinc-950">{paymentMethod}</strong>
                </div>
                {transactionRef && (
                  <div>
                    <span className="text-zinc-500">Txn / Cheque Ref:</span>{' '}
                    <strong className="font-mono text-zinc-950">{transactionRef}</strong>
                  </div>
                )}
                <div>
                  <span className="text-zinc-500">Remaining Invoice Bal:</span>{' '}
                  <strong className="font-mono text-rose-700">{currency} {remainingBalance.toLocaleString()}</strong>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-dashed border-zinc-300 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 text-[11px]">
              <div className="flex items-center gap-2 text-zinc-600">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  Received By: <strong className="text-zinc-900">{receivedBy}</strong> ({receiptData.receivedByRole || 'Cashier'})
                </span>
              </div>
              <div className="text-right">
                <div className="w-44 border-t border-zinc-700 pt-1 font-bold text-zinc-800 text-center">
                  Cashier / Accounts Stamp
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
