'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Wallet, FileText, ReceiptText, History, Printer, AlertCircle, CheckCircle2 } from 'lucide-react';
import { formatDateDMY } from '@/lib/utils';
import api from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import ThreeCopyFeeSlipModal from '@/components/fees/ThreeCopyFeeSlipModal';
import OfficialReceiptModal from '@/components/fees/OfficialReceiptModal';

export default function StudentPortalFeesPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('invoices');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [schoolSetting, setSchoolSetting] = useState(null);
  const [challanOpen, setChallanOpen] = useState(false);
  const [challanSlip, setChallanSlip] = useState(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptData, setReceiptData] = useState(null);

  const loadMyFees = useCallback(async () => {
    if (!user) return;
    try {
      setLoading(true);
      const [ledRes, setRes] = await Promise.all([
        api.get('/fees/collect', {
          params: {
            ledger: '1',
            ...(user.referenceId ? { studentId: user.referenceId } : {}),
            ...(user.admissionNo ? { admissionNo: user.admissionNo } : {})
          }
        }).catch(() => null),
        api.get('/setting').catch(() => null)
      ]);
      if (ledRes?.success) setData(ledRes.data);
      if (setRes?.success) setSchoolSetting(setRes.data);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadMyFees();
  }, [loadMyFees]);

  const summary = data?.summary || {};
  const invoices = data?.invoices || [];
  const receipts = data?.receipts || [];
  const ledger = data?.ledger || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-950 flex items-center gap-2">
          <Wallet className="h-6 w-6 text-[#084A86]" />
          My Fees, Challans &amp; Official Receipts
        </h1>
        <p className="text-xs text-zinc-500 mt-1">
          View your assigned fee schedule, download fee challans, inspect verified official receipts, and check your financial ledger.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-zinc-500">Total Billed (Net)</div>
          <div className="text-xl font-black font-mono text-zinc-950 mt-1">Rs. {(summary.totalNetPayable || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-emerald-700">Confirmed Paid</div>
          <div className="text-xl font-black font-mono text-emerald-700 mt-1">Rs. {(summary.totalPaid || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-rose-700">Outstanding Balance</div>
          <div className="text-xl font-black font-mono text-rose-700 mt-1">Rs. {(summary.totalOutstanding || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-blue-700">Concessions / Advance Cr</div>
          <div className="text-xl font-black font-mono text-blue-700 mt-1">
            Rs. {(summary.totalDiscounts || 0).toLocaleString()} / {(summary.availableAdvanceCredit || 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex bg-zinc-100 p-1 rounded-xl border border-zinc-200">
        {[
          { id: 'invoices', label: `Fee Invoices (${invoices.length})`, icon: FileText },
          { id: 'receipts', label: `Official Receipts (${receipts.length})`, icon: ReceiptText },
          { id: 'ledger', label: `Statement Ledger (${ledger.length})`, icon: History }
        ].map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === t.id ? 'bg-[#084A86] text-white' : 'text-zinc-600'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white border border-zinc-200 rounded-xl p-12 text-center text-xs text-zinc-400">
          Loading fee records...
        </div>
      ) : tab === 'invoices' ? (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Invoice No &amp; Period</th>
                  <th className="px-4 py-3">Particulars</th>
                  <th className="px-4 py-3 text-right">Subtotal</th>
                  <th className="px-4 py-3 text-right">Discount / Fine</th>
                  <th className="px-4 py-3 text-right">Net Payable</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Challan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {invoices.length === 0 ? (
                  <tr><td colSpan="9" className="px-4 py-10 text-center text-zinc-400">No invoices found.</td></tr>
                ) : invoices.map(inv => (
                  <tr key={inv._id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3 font-mono">
                      <div className="font-bold text-[#084A86]">{inv.invoiceNo || inv.challanNo}</div>
                      <div className="text-[10px] text-zinc-500">{inv.billingMonth || formatDateDMY(inv.date)}</div>
                    </td>
                    <td className="px-4 py-3">{inv.feeType}</td>
                    <td className="px-4 py-3 text-right font-mono">Rs. {Number(inv.subtotal ?? inv.amount).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      -{Number(inv.approvedDiscount ?? inv.waiver ?? 0).toLocaleString()} / +{Number(inv.applicableFine ?? inv.fine ?? 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold">Rs. {Number(inv.netPayable ?? inv.amount).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 font-bold">Rs. {Number(inv.paid || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-mono text-rose-700 font-black">Rs. {Number(inv.balance || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 font-bold">{inv.status}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { setChallanSlip(inv); setChallanOpen(true); }}
                        className="h-7 px-2 text-[10px] font-bold cursor-pointer"
                      >
                        <Printer className="h-3 w-3 mr-1" /> Challan
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'receipts' ? (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Official Receipt No</th>
                  <th className="px-4 py-3">Payment Date</th>
                  <th className="px-4 py-3">Linked Invoice</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount Paid</th>
                  <th className="px-4 py-3 text-right">Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {receipts.length === 0 ? (
                  <tr><td colSpan="6" className="px-4 py-10 text-center text-zinc-400">No confirmed receipts yet.</td></tr>
                ) : receipts.map(rc => (
                  <tr key={rc._id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3 font-mono font-bold text-[#084A86]">{rc.receiptNo}</td>
                    <td className="px-4 py-3">{formatDateDMY(rc.paymentDate)}</td>
                    <td className="px-4 py-3 font-mono">{rc.invoiceNo || '—'}</td>
                    <td className="px-4 py-3">{rc.paymentMethod}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">Rs. {Number(rc.receivedAmount).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { setReceiptData(rc); setReceiptOpen(true); }}
                        className="h-7 px-2 text-[10px] font-bold text-emerald-700 border-emerald-200 cursor-pointer"
                      >
                        <Printer className="h-3 w-3 mr-1" /> Receipt
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Ref / Type</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Debit (+)</th>
                  <th className="px-4 py-3 text-right">Credit (−)</th>
                  <th className="px-4 py-3 text-right">Running Bal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {ledger.length === 0 ? (
                  <tr><td colSpan="6" className="px-4 py-10 text-center text-zinc-400">No ledger movements yet.</td></tr>
                ) : ledger.map(entry => (
                  <tr key={entry._id}>
                    <td className="px-4 py-3">{formatDateDMY(entry.entryDate)}</td>
                    <td className="px-4 py-3 font-mono">{entry.entryNo} ({entry.entryType})</td>
                    <td className="px-4 py-3">{entry.description}</td>
                    <td className="px-4 py-3 text-right font-mono text-rose-700">{entry.debit > 0 ? `Rs. ${Number(entry.debit).toLocaleString()}` : '—'}</td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700">{entry.credit > 0 ? `Rs. ${Number(entry.credit).toLocaleString()}` : '—'}</td>
                    <td className="px-4 py-3 text-right font-mono font-black">Rs. {Number(entry.runningBalance).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ThreeCopyFeeSlipModal
        isOpen={challanOpen}
        onClose={() => setChallanOpen(false)}
        slipData={challanSlip}
        schoolSetting={schoolSetting}
      />

      <OfficialReceiptModal
        isOpen={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        receiptData={receiptData}
        schoolSetting={schoolSetting}
      />
    </div>
  );
}
