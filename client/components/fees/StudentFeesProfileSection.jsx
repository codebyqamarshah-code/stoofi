'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Wallet,
  FileText,
  ReceiptText,
  History,
  Printer,
  CreditCard,
  Layers,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { formatDateDMY } from '@/lib/utils';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import ThreeCopyFeeSlipModal from '@/components/fees/ThreeCopyFeeSlipModal';
import OfficialReceiptModal from '@/components/fees/OfficialReceiptModal';

export default function StudentFeesProfileSection({ studentId, admissionNo }) {
  const [tab, setTab] = useState('invoices'); // 'invoices' | 'receipts' | 'ledger' | 'assignments'
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [schoolSetting, setSchoolSetting] = useState(null);
  const [challanOpen, setChallanOpen] = useState(false);
  const [challanSlip, setChallanSlip] = useState(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptData, setReceiptData] = useState(null);

  const loadFeesProfile = useCallback(async () => {
    if (!studentId && !admissionNo) return;
    try {
      setLoading(true);
      const [ledRes, setRes] = await Promise.all([
        api.get('/fees/collect', { params: { ledger: '1', studentId, admissionNo } }).catch(() => null),
        api.get('/setting').catch(() => null)
      ]);
      if (ledRes?.success) setData(ledRes.data);
      if (setRes?.success) setSchoolSetting(setRes.data);
    } finally {
      setLoading(false);
    }
  }, [studentId, admissionNo]);

  useEffect(() => {
    loadFeesProfile();
  }, [loadFeesProfile]);

  const summary = data?.summary || {};
  const invoices = data?.invoices || [];
  const receipts = data?.receipts || [];
  const ledger = data?.ledger || [];
  const assignments = data?.assignments || [];

  return (
    <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-zinc-100 bg-zinc-50">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-[#084A86]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-800">
            Student Fees Summary, Receipts &amp; Authoritative Ledger
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/fees/assignments">
            <Button size="sm" variant="outline" className="h-7 text-[11px] font-bold cursor-pointer">
              <Layers className="h-3 w-3 mr-1" /> Manage Fee Plan
            </Button>
          </Link>
          <Link href="/dashboard/fees/collection">
            <Button size="sm" style={{ backgroundColor: '#084A86' }} className="h-7 text-[11px] font-bold text-white cursor-pointer">
              <CreditCard className="h-3 w-3 mr-1" /> Collect Fee
            </Button>
          </Link>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {loading ? (
          <div className="py-10 text-center text-xs text-zinc-400">Loading student financial profile...</div>
        ) : (
          <>
            {/* Financial Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-500">Assigned Plan / Cycle</div>
                <div className="text-sm font-black font-mono text-zinc-900 mt-0.5">
                  Rs. {(summary.totalAssignedFees || 0).toLocaleString()}
                </div>
              </div>
              <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-500">Total Billed (Net)</div>
                <div className="text-sm font-black font-mono text-zinc-900 mt-0.5">
                  Rs. {(summary.totalNetPayable || 0).toLocaleString()}
                </div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-emerald-700">Confirmed Paid</div>
                <div className="text-sm font-black font-mono text-emerald-800 mt-0.5">
                  Rs. {(summary.totalPaid || 0).toLocaleString()}
                </div>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-rose-700">Outstanding Balance</div>
                <div className="text-sm font-black font-mono text-rose-800 mt-0.5">
                  Rs. {(summary.totalOutstanding || 0).toLocaleString()}
                </div>
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-blue-700">Discounts / Waivers</div>
                <div className="text-sm font-black font-mono text-blue-800 mt-0.5">
                  Rs. {(summary.totalDiscounts || 0).toLocaleString()}
                </div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-amber-800">Carry Forward / Credit</div>
                <div className="text-sm font-black font-mono text-amber-900 mt-0.5">
                  Rs. {(summary.carryForwardTotal || 0).toLocaleString()} / Cr {(summary.availableAdvanceCredit || 0).toLocaleString()}
                </div>
              </div>
            </div>

            {/* Inner Tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 pb-2">
              {[
                { id: 'invoices', label: `Invoices (${invoices.length})`, icon: FileText },
                { id: 'receipts', label: `Official Receipts (${receipts.length})`, icon: ReceiptText },
                { id: 'ledger', label: `Statement Ledger (${ledger.length})`, icon: History },
                { id: 'assignments', label: `Fee Assignments (${assignments.length})`, icon: Layers }
              ].map(t => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      tab === t.id ? 'bg-[#084A86] text-white' : 'text-zinc-600 hover:bg-zinc-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" /> {t.label}
                  </button>
                );
              })}
            </div>

            {/* Tab Views */}
            {tab === 'invoices' && (
              <div className="overflow-x-auto border border-zinc-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                    <tr>
                      <th className="px-3 py-2">Invoice / Period</th>
                      <th className="px-3 py-2">Particulars</th>
                      <th className="px-3 py-2 text-right">Net Payable</th>
                      <th className="px-3 py-2 text-right">Paid</th>
                      <th className="px-3 py-2 text-right">Balance</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Challan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {invoices.length === 0 ? (
                      <tr><td colSpan="7" className="px-3 py-6 text-center text-zinc-400">No invoices issued yet.</td></tr>
                    ) : invoices.map(inv => (
                      <tr key={inv._id} className="hover:bg-zinc-50">
                        <td className="px-3 py-2 font-mono">
                          <div className="font-bold text-[#084A86]">{inv.invoiceNo || inv.challanNo || 'LEGACY'}</div>
                          <div className="text-[10px] text-zinc-500">{inv.billingMonth || formatDateDMY(inv.date)}</div>
                        </td>
                        <td className="px-3 py-2">{inv.feeType || 'Tuition Fee'}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">Rs. {Number(inv.netPayable || inv.amount).toLocaleString()}</td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-700">Rs. {Number(inv.paid || 0).toLocaleString()}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-rose-700">Rs. {Number(inv.balance || 0).toLocaleString()}</td>
                        <td className="px-3 py-2 font-bold">{inv.status}</td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { setChallanSlip(inv); setChallanOpen(true); }}
                            className="h-6 px-2 text-[10px] font-bold cursor-pointer"
                          >
                            <Printer className="h-3 w-3 mr-1" /> Challan
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'receipts' && (
              <div className="overflow-x-auto border border-zinc-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                    <tr>
                      <th className="px-3 py-2">Receipt No</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Invoice(s)</th>
                      <th className="px-3 py-2">Method</th>
                      <th className="px-3 py-2 text-right">Amount Received</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Print</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {receipts.length === 0 ? (
                      <tr><td colSpan="7" className="px-3 py-6 text-center text-zinc-400">No official receipts generated yet.</td></tr>
                    ) : receipts.map(rc => (
                      <tr key={rc._id} className="hover:bg-zinc-50">
                        <td className="px-3 py-2 font-mono font-bold text-[#084A86]">{rc.receiptNo}</td>
                        <td className="px-3 py-2">{formatDateDMY(rc.paymentDate)}</td>
                        <td className="px-3 py-2 font-mono">{rc.invoiceNo || '—'}</td>
                        <td className="px-3 py-2">{rc.paymentMethod}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">Rs. {Number(rc.receivedAmount).toLocaleString()}</td>
                        <td className="px-3 py-2">{rc.status}</td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { setReceiptData(rc); setReceiptOpen(true); }}
                            className="h-6 px-2 text-[10px] font-bold text-emerald-700 border-emerald-200 cursor-pointer"
                          >
                            <Printer className="h-3 w-3 mr-1" /> Receipt
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'ledger' && (
              <div className="overflow-x-auto border border-zinc-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Ref / Type</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2 text-right">Debit (+)</th>
                      <th className="px-3 py-2 text-right">Credit (−)</th>
                      <th className="px-3 py-2 text-right">Running Bal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {ledger.length === 0 ? (
                      <tr><td colSpan="6" className="px-3 py-6 text-center text-zinc-400">No ledger movements recorded yet.</td></tr>
                    ) : ledger.map(entry => (
                      <tr key={entry._id} className="hover:bg-zinc-50">
                        <td className="px-3 py-2 whitespace-nowrap text-zinc-600">{formatDateDMY(entry.entryDate)}</td>
                        <td className="px-3 py-2">
                          <div className="font-mono font-bold text-[#084A86]">{entry.entryNo}</div>
                          <div className="text-[10px] text-zinc-500">{entry.entryType}</div>
                        </td>
                        <td className="px-3 py-2 text-zinc-800">{entry.description}</td>
                        <td className="px-3 py-2 text-right font-mono text-rose-700">{entry.debit > 0 ? `Rs. ${Number(entry.debit).toLocaleString()}` : '—'}</td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-700">{entry.credit > 0 ? `Rs. ${Number(entry.credit).toLocaleString()}` : '—'}</td>
                        <td className="px-3 py-2 text-right font-mono font-black text-zinc-950">Rs. {Number(entry.runningBalance).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'assignments' && (
              <div className="space-y-2.5">
                {assignments.length === 0 ? (
                  <div className="text-center py-6 text-xs text-zinc-400">No Fee Structure assigned yet. Click Manage Fee Plan above.</div>
                ) : assignments.map(asg => (
                  <div key={asg._id} className="p-3.5 border border-zinc-200 rounded-xl bg-zinc-50/50 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-zinc-950">{asg.feeStructureName} ({asg.billingFrequency})</div>
                      <div className="text-[11px] text-zinc-500">
                        {asg.programName} • Session: {asg.sessionName} • Effective: {formatDateDMY(asg.effectiveStartDate)}
                      </div>
                      {asg.concessionType && asg.concessionType !== 'None' && (
                        <div className="text-[10px] font-bold text-emerald-700 mt-0.5">
                          Concession: {asg.concessionType} (−Rs. {Number(asg.approvedDiscount || 0).toLocaleString()})
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-black text-[#084A86]">Rs. {Number(asg.netPayablePerCycle).toLocaleString()} / cycle</div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        asg.status === 'Active' ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-200 text-zinc-700'
                      }`}>{asg.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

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
