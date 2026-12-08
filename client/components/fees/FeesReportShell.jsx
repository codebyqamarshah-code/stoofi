'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Search,
  RotateCcw,
  FileBarChart,
  Printer,
  CheckCircle2,
  AlertCircle,
  Clock,
  DollarSign,
  Users,
  Wallet,
  Building
} from 'lucide-react';
import { formatDateDMY } from '@/lib/utils';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import TableExportToolbar from '@/components/ui/TableExportToolbar';

const REPORT_TABS = [
  { id: 'overview', label: 'Summary & Monthly' },
  { id: 'payment', label: 'Collection Register' },
  { id: 'program', label: 'Program-Wise' },
  { id: 'class', label: 'Class / Section' },
  { id: 'balance', label: 'Student Balances' },
  { id: 'due', label: 'Defaulters & Overdue' },
  { id: 'discount', label: 'Discounts / Waivers' },
  { id: 'fine', label: 'Late Fines' },
  { id: 'method', label: 'Payment Methods' },
  { id: 'bank_verification', label: 'Bank Verification' },
  { id: 'carry_forward', label: 'Carry Forward' },
  { id: 'cashier', label: 'Cashier Collection' },
  { id: 'wallet', label: 'Wallet & Refunds' }
];

export default function FeesReportShell({
  defaultReport = 'overview',
  pageTitle = 'Fees & Financial Reports',
  pageSubtitle = 'Live authoritative reporting sourced strictly from confirmed receipts, issued invoices, and ledger entries.'
}) {
  const [activeTab, setActiveTab] = useState(defaultReport);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({});
  const [reportData, setReportData] = useState({});
  const [programsList, setProgramsList] = useState([]);
  const [sessionsList, setSessionsList] = useState([]);

  const [filters, setFilters] = useState({
    billingMonth: 'ALL',
    sessionName: 'ALL',
    programName: 'ALL',
    paymentMethod: 'ALL',
    status: 'ALL',
    dateFrom: '',
    dateTo: '',
    search: ''
  });

  useEffect(() => {
    Promise.all([
      api.get('/program').catch(() => null),
      api.get('/academic-session').catch(() => null)
    ]).then(([pRes, sRes]) => {
      if (pRes?.success && Array.isArray(pRes.data)) setProgramsList(pRes.data);
      if (sRes?.success && Array.isArray(sRes.data)) setSessionsList(sRes.data);
    });
  }, []);

  const fetchReport = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/report/fees', {
        params: { ...filters, type: activeTab }
      });
      if (res?.success) {
        setSummary(res.summary || {});
        setReportData(res.data || {});
      }
    } catch (err) {
      console.error('Report load error:', err);
    } finally {
      setLoading(false);
    }
  }, [filters, activeTab]);

  useEffect(() => {
    const t = setTimeout(() => fetchReport(), 200);
    return () => clearTimeout(t);
  }, [fetchReport]);

  const { rows, columns, title } = useMemo(() => {
    const d = reportData || {};
    switch (activeTab) {
      case 'payment':
        return {
          title: 'Fee Collection & Receipts Report',
          columns: [
            { key: 'receiptNo', label: 'Receipt / Invoice' },
            { key: 'dateStr', label: 'Date' },
            { key: 'studentName', label: 'Student' },
            { key: 'admissionNo', label: 'Adm No' },
            { key: 'invoiceNo', label: 'Linked Invoice' },
            { key: 'paymentMethod', label: 'Method' },
            { key: 'transactionRef', label: 'Reference' },
            { key: 'amount', label: 'Amount (Rs.)' },
            { key: 'collectedBy', label: 'Cashier' }
          ],
          rows: (d.payments || []).map(p => ({ ...p, dateStr: formatDateDMY(p.date) }))
        };
      case 'program':
        return {
          title: 'Program-Wise Fee Collection Summary',
          columns: [
            { key: 'program', label: 'Program / Class' },
            { key: 'count', label: 'Invoices' },
            { key: 'billed', label: 'Total Billed (Rs.)' },
            { key: 'discount', label: 'Discounts (Rs.)' },
            { key: 'fine', label: 'Fines (Rs.)' },
            { key: 'paid', label: 'Collected (Rs.)' },
            { key: 'balance', label: 'Outstanding (Rs.)' }
          ],
          rows: d.byProgram || []
        };
      case 'class':
        return {
          title: 'Class & Section-Wise Collection',
          columns: [
            { key: 'classSection', label: 'Class (Section)' },
            { key: 'count', label: 'Invoices' },
            { key: 'billed', label: 'Net Billed (Rs.)' },
            { key: 'paid', label: 'Collected (Rs.)' },
            { key: 'balance', label: 'Balance (Rs.)' }
          ],
          rows: d.byClassSection || []
        };
      case 'balance':
        return {
          title: 'Student-Wise Fee Balance Statement',
          columns: [
            { key: 'admissionNo', label: 'Adm No' },
            { key: 'studentName', label: 'Student Name' },
            { key: 'programName', label: 'Program / Class' },
            { key: 'invoiceCount', label: 'Invoices' },
            { key: 'totalBilled', label: 'Net Billed (Rs.)' },
            { key: 'totalDiscount', label: 'Discounts (Rs.)' },
            { key: 'totalPaid', label: 'Paid (Rs.)' },
            { key: 'outstandingBalance', label: 'Outstanding (Rs.)' }
          ],
          rows: d.studentBalances || []
        };
      case 'due':
        return {
          title: 'Unpaid / Partial / Overdue Defaulters Report',
          columns: [
            { key: 'admissionNo', label: 'Adm No' },
            { key: 'studentName', label: 'Student' },
            { key: 'programName', label: 'Program' },
            { key: 'phone', label: 'Phone' },
            { key: 'overdueCount', label: 'Overdue Invoices' },
            { key: 'totalBilled', label: 'Billed (Rs.)' },
            { key: 'totalPaid', label: 'Paid (Rs.)' },
            { key: 'outstandingBalance', label: 'Due Balance (Rs.)' },
            { key: 'dueStr', label: 'Earliest Due' }
          ],
          rows: (d.defaulters || []).map(x => ({ ...x, dueStr: x.earliestDueDate ? formatDateDMY(x.earliestDueDate) : '—' }))
        };
      case 'discount':
        return {
          title: 'Approved Discounts, Waivers & Scholarships Report',
          columns: [
            { key: 'invoiceNo', label: 'Invoice No' },
            { key: 'student', label: 'Student' },
            { key: 'admissionNo', label: 'Adm No' },
            { key: 'programName', label: 'Program' },
            { key: 'subtotal', label: 'Original Fee' },
            { key: 'approvedDiscount', label: 'Discount / Waiver' },
            { key: 'netPayable', label: 'Final Net Payable' },
            { key: 'discountReason', label: 'Reason' }
          ],
          rows: (d.waiverInvoices || []).map(i => ({
            ...i,
            discountReason: i.discountReason || 'Fee Concession'
          }))
        };
      case 'fine':
        return {
          title: 'Late Fee & Fine Collection Report',
          columns: [
            { key: 'invoiceNo', label: 'Invoice No' },
            { key: 'student', label: 'Student' },
            { key: 'admissionNo', label: 'Adm No' },
            { key: 'billingMonth', label: 'Period' },
            { key: 'applicableFine', label: 'Fine Charged (Rs.)' },
            { key: 'status', label: 'Invoice Status' },
            { key: 'fineReason', label: 'Reason / Note' }
          ],
          rows: (d.finesInvoices || []).map(i => ({
            ...i,
            fineReason: i.fineReason || 'Late Fee / Surcharge'
          }))
        };
      case 'method':
        return {
          title: 'Payment Method-Wise Collection Breakdown',
          columns: [
            { key: 'paymentMethod', label: 'Payment Method' },
            { key: 'transactions', label: 'Count' },
            { key: 'amount', label: 'Total Amount (Rs.)' }
          ],
          rows: d.byMethod || []
        };
      case 'bank_verification':
        return {
          title: 'Bank Deposit Verification Status Report',
          columns: [
            { key: 'dateStr', label: 'Deposit Date' },
            { key: 'studentName', label: 'Student' },
            { key: 'admissionNo', label: 'Adm No' },
            { key: 'bankName', label: 'Bank' },
            { key: 'transactionId', label: 'Txn Ref' },
            { key: 'amount', label: 'Amount (Rs.)' },
            { key: 'allocationStatus', label: 'Allocation' },
            { key: 'receiptNo', label: 'Receipt No' },
            { key: 'status', label: 'Status' }
          ],
          rows: (d.bankPayments || []).map(b => ({ ...b, dateStr: formatDateDMY(b.date || b.createdAt), receiptNo: b.receiptNo || '—' }))
        };
      case 'carry_forward':
        return {
          title: 'Session Carry-Forward Rollover History',
          columns: [
            { key: 'batchNo', label: 'Batch No' },
            { key: 'sourceSessionName', label: 'From Session' },
            { key: 'targetSessionName', label: 'To Session' },
            { key: 'totalStudents', label: 'Students' },
            { key: 'totalAmountTransferred', label: 'Transferred (Rs.)' },
            { key: 'createdByName', label: 'Executed By' },
            { key: 'dateStr', label: 'Date' }
          ],
          rows: (d.carryBatches || []).map(b => ({ ...b, dateStr: formatDateDMY(b.createdAt) }))
        };
      case 'cashier':
        return {
          title: 'User / Cashier-Wise Confirmed Receipt Report',
          columns: [
            { key: 'cashier', label: 'Cashier / Officer' },
            { key: 'role', label: 'Role' },
            { key: 'receipts', label: 'Receipts Issued' },
            { key: 'totalCollected', label: 'Total Collected (Rs.)' }
          ],
          rows: d.byCashier || []
        };
      case 'wallet':
        return {
          title: 'Student Wallet & Advance Credit Activity',
          columns: [
            { key: 'dateStr', label: 'Date' },
            { key: 'student', label: 'Student' },
            { key: 'type', label: 'Type' },
            { key: 'amount', label: 'Amount (Rs.)' },
            { key: 'paymentMethod', label: 'Method' },
            { key: 'note', label: 'Notes' }
          ],
          rows: (d.walletTransactions || []).map(w => ({ ...w, dateStr: formatDateDMY(w.createdAt || w.date) }))
        };
      default:
        return {
          title: 'Monthly Billing & Collection Summary',
          columns: [
            { key: 'billingMonth', label: 'Billing Month' },
            { key: 'count', label: 'Invoices Issued' },
            { key: 'billed', label: 'Total Billed (Rs.)' },
            { key: 'paid', label: 'Confirmed Collected (Rs.)' },
            { key: 'balance', label: 'Outstanding (Rs.)' }
          ],
          rows: d.byMonth || []
        };
    }
  }, [activeTab, reportData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 tracking-tight flex items-center gap-2">
            <FileBarChart className="h-6 w-6 text-[#084A86]" />
            {pageTitle}
          </h1>
          <p className="text-xs text-zinc-500 mt-1">{pageSubtitle}</p>
        </div>
        <div className="flex items-center text-xs text-zinc-400">
          <Link href="/dashboard" className="hover:text-zinc-600">Dashboard</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <Link href="/dashboard/report/fees" className="hover:text-zinc-600">Reports</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <span className="text-zinc-950 font-bold">{title}</span>
        </div>
      </div>

      {/* Authoritative Live KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-zinc-500">Total Billed</div>
          <div className="text-lg font-black font-mono text-zinc-950 mt-0.5">Rs. {(summary.totalInvoiced || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-emerald-700">Confirmed Paid</div>
          <div className="text-lg font-black font-mono text-emerald-700 mt-0.5">Rs. {(summary.totalCollected || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-rose-700">Outstanding Due</div>
          <div className="text-lg font-black font-mono text-rose-700 mt-0.5">Rs. {(summary.totalOutstanding || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-blue-700">Discounts Given</div>
          <div className="text-lg font-black font-mono text-blue-700 mt-0.5">Rs. {(summary.totalDiscounts || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-amber-700">Late Fines</div>
          <div className="text-lg font-black font-mono text-amber-800 mt-0.5">Rs. {(summary.totalFines || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-zinc-600">Pending Bank Slips</div>
          <div className="text-lg font-black font-mono text-zinc-800 mt-0.5">{summary.pendingBankCount || 0} (Rs. {(summary.pendingBankAmount || 0).toLocaleString()})</div>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-zinc-100 p-1.5 rounded-xl border border-zinc-200">
        {REPORT_TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              activeTab === tab.id ? 'bg-[#084A86] text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-950 hover:bg-white/60'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={filters.search}
              onChange={e => setFilters({ ...filters, search: e.target.value })}
              placeholder="Search student, admission no, invoice, receipt..."
              className="pl-9 h-9 text-xs rounded-xl"
            />
          </div>
          <div className="flex items-center gap-2">
            <TableExportToolbar data={rows} columns={columns} title={title} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="h-9 text-xs font-bold cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 mr-1.5" /> Print
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-zinc-100">
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Billing Month</label>
            <input
              type="month"
              value={filters.billingMonth === 'ALL' ? '' : filters.billingMonth}
              onChange={e => setFilters({ ...filters, billingMonth: e.target.value || 'ALL' })}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Program</label>
            <select
              value={filters.programName}
              onChange={e => setFilters({ ...filters, programName: e.target.value })}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
            >
              <option value="ALL">All Programs</option>
              {programsList.map(p => <option key={p._id} value={p.name}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Session</label>
            <select
              value={filters.sessionName}
              onChange={e => setFilters({ ...filters, sessionName: e.target.value })}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
            >
              <option value="ALL">All Sessions</option>
              {sessionsList.map(s => <option key={s._id} value={s.name}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Method</label>
            <select
              value={filters.paymentMethod}
              onChange={e => setFilters({ ...filters, paymentMethod: e.target.value })}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
            >
              <option value="ALL">All Methods</option>
              <option value="Cash">Cash</option>
              <option value="Bank Deposit">Bank Deposit</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cheque">Cheque</option>
              <option value="JazzCash">JazzCash</option>
              <option value="Easypaisa">Easypaisa</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">From Date</label>
            <input type="date" value={filters.dateFrom} onChange={e => setFilters({ ...filters, dateFrom: e.target.value })} className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2" />
          </div>
          <div className="flex items-end gap-1">
            <div className="flex-1">
              <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">To Date</label>
              <input type="date" value={filters.dateTo} onChange={e => setFilters({ ...filters, dateTo: e.target.value })} className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2" />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFilters({ billingMonth: 'ALL', sessionName: 'ALL', programName: 'ALL', paymentMethod: 'ALL', status: 'ALL', dateFrom: '', dateTo: '', search: '' })}
              className="h-8 px-2 text-xs cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Report Data Table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-700">{title}</h2>
          <span className="text-[11px] font-semibold text-zinc-500">{rows.length} record(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
              <tr>
                {columns.map(col => (
                  <th key={col.key} className="px-4 py-3 whitespace-nowrap">{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-zinc-400">Calculating report from database...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-zinc-400">No records match the selected filters.</td></tr>
              ) : rows.map((row, idx) => (
                <tr key={row._id || row.admissionNo || idx} className="hover:bg-blue-50/30">
                  {columns.map(col => {
                    const val = row[col.key];
                    const isMoney = typeof val === 'number' && !['count', 'invoiceCount', 'overdueCount', 'transactions', 'receipts', 'totalStudents'].includes(col.key);
                    return (
                      <td key={col.key} className={`px-4 py-3 ${isMoney ? 'font-mono font-bold text-zinc-900' : 'text-zinc-800'}`}>
                        {isMoney ? `Rs. ${Number(val).toLocaleString()}` : (val ?? '—')}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
