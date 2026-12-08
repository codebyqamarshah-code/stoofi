'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Search,
  Wallet,
  CreditCard,
  Banknote,
  Printer,
  FileText,
  CheckCircle2,
  AlertCircle,
  Clock,
  X,
  Eye,
  RotateCcw,
  ReceiptText,
  History,
  Undo2,
  Users,
  BookOpen
} from 'lucide-react';
import { formatDateDMY } from '@/lib/utils';
import api from '@/services/api';
import TableExportToolbar from '@/components/ui/TableExportToolbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import ThreeCopyFeeSlipModal from '@/components/fees/ThreeCopyFeeSlipModal';
import OfficialReceiptModal from '@/components/fees/OfficialReceiptModal';
import StudentAvatar from '@/components/student/StudentAvatar';

// Kept exported for backward compatibility if any utility imports it
export function calculateStudentExpectedFee(s) {
  if (!s) return 0;
  if (s.feeNetPayable && Number(s.feeNetPayable) > 0) return Number(s.feeNetPayable);
  return Number(s.feeTuition || s.monthlyFee || 0);
}

const PAYMENT_METHODS = [
  'Cash',
  'Bank Deposit',
  'Bank Transfer',
  'Cheque',
  'JazzCash',
  'Easypaisa',
  'Other'
];

const STATUS_STYLE = {
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Partial: 'bg-amber-50 text-amber-800 border-amber-200',
  Unpaid: 'bg-rose-50 text-rose-700 border-rose-200',
  Overdue: 'bg-red-100 text-red-800 border-red-300',
  'No Invoice': 'bg-zinc-100 text-zinc-600 border-zinc-200'
};

export default function FeesCollectionPage() {
  const [activeTab, setActiveTab] = useState('directory'); // 'directory' | 'receipts'
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Directory State
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({
    totalStudents: 0,
    totalInvoiced: 0,
    totalCollectedPeriod: 0,
    totalOutstandingPeriod: 0,
    totalOutstandingOverall: 0,
    fullyPaidCount: 0,
    partialCount: 0,
    unpaidCount: 0,
    overdueCount: 0,
    todaysCollection: 0
  });
  const [bankAccounts, setBankAccounts] = useState([]);
  const [sessionsList, setSessionsList] = useState([]);
  const [programsList, setProgramsList] = useState([]);
  const [schoolSetting, setSchoolSetting] = useState(null);

  // Filters (Period defaults to ALL so unpaid prior balances are always visible without fake resets)
  const [filters, setFilters] = useState({
    billingMonth: 'ALL',
    sessionName: 'ALL',
    programName: 'ALL',
    semesterLabel: 'ALL',
    section: 'ALL',
    status: 'ALL',
    paymentMethod: 'ALL',
    dateFrom: '',
    dateTo: '',
    search: ''
  });

  // Receipts Register Tab State
  const [receiptsList, setReceiptsList] = useState([]);
  const [receiptsLoading, setReceiptsLoading] = useState(false);
  const [receiptSearch, setReceiptSearch] = useState('');

  // Collect Modal State
  const [collectOpen, setCollectOpen] = useState(false);
  const [collectStudent, setCollectStudent] = useState(null);
  const [collectAllocations, setCollectAllocations] = useState([]); // [{ invoiceId, invoiceNo, billingMonth, balance, selected, payAmount }]
  const [collectForm, setCollectForm] = useState({
    paidAmount: '',
    discount: 0,
    fine: 0,
    paymentMethod: 'Cash',
    bankAccountId: '',
    bankName: '',
    transactionRef: '',
    chequeNumber: '',
    chequeDate: '',
    paymentDate: new Date().toISOString().split('T')[0],
    allowAdvanceCredit: false,
    remarks: ''
  });
  const [submitting, setSubmitting] = useState(false);

  // Ledger Drawer Modal State
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerData, setLedgerData] = useState(null);

  // Reverse Payment Modal State
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [reverseReason, setReverseReason] = useState('');

  // Challan & Receipt Modals
  const [challanOpen, setChallanOpen] = useState(false);
  const [challanSlipData, setChallanSlipData] = useState(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptModalData, setReceiptModalData] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    const loadMaster = async () => {
      const [sessRes, progRes, setRes] = await Promise.all([
        api.get('/academic-session').catch(() => null),
        api.get('/program').catch(() => null),
        api.get('/setting').catch(() => null)
      ]);
      if (sessRes?.success && Array.isArray(sessRes.data)) setSessionsList(sessRes.data);
      if (progRes?.success && Array.isArray(progRes.data)) setProgramsList(progRes.data);
      if (setRes?.success) setSchoolSetting(setRes.data);
    };
    loadMaster();
  }, []);

  const fetchDirectory = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/fees/collect', { params: filters });
      if (res?.success && res.data) {
        setRows(res.data.rows || []);
        setSummary(res.data.summary || {});
        setBankAccounts(res.data.bankAccounts || []);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load fee collection desk', 'error');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  const fetchReceipts = useCallback(async () => {
    try {
      setReceiptsLoading(true);
      const res = await api.get('/fees/receipts', { params: { search: receiptSearch, limit: 100 } });
      if (res?.success) setReceiptsList(res.data || []);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load receipts', 'error');
    } finally {
      setReceiptsLoading(false);
    }
  }, [receiptSearch]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (activeTab === 'directory') fetchDirectory();
      else fetchReceipts();
    }, 200);
    return () => clearTimeout(t);
  }, [activeTab, fetchDirectory, fetchReceipts]);

  const openCollectModal = (row) => {
    setCollectStudent(row);
    const open = (row.openInvoices || []).map((inv, idx) => ({
      invoiceId: inv._id,
      invoiceNo: inv.invoiceNo || inv.challanNo || 'Invoice',
      billingMonth: inv.billingMonth || '—',
      dueDate: inv.dueDate,
      balance: Number(inv.balance || 0),
      selected: idx === 0 || openDefaultSelect(row.openInvoices, idx),
      payAmount: Number(inv.balance || 0)
    }));

    function openDefaultSelect(list, idx) {
      return list.length <= 3 ? true : idx === 0;
    }

    const initialPaySum = open.filter(a => a.selected).reduce((s, a) => s + a.balance, 0);
    setCollectAllocations(open);
    setCollectForm({
      paidAmount: initialPaySum > 0 ? String(initialPaySum) : '',
      discount: 0,
      fine: 0,
      paymentMethod: 'Cash',
      bankAccountId: '',
      bankName: '',
      transactionRef: '',
      chequeNumber: '',
      chequeDate: '',
      paymentDate: new Date().toISOString().split('T')[0],
      allowAdvanceCredit: open.length === 0,
      remarks: ''
    });
    setCollectOpen(true);
  };

  const toggleInvoiceSelection = (invoiceId) => {
    const updated = collectAllocations.map(a =>
      a.invoiceId === invoiceId ? { ...a, selected: !a.selected } : a
    );
    setCollectAllocations(updated);
    const selectedSum = updated.filter(a => a.selected).reduce((s, a) => s + a.balance, 0);
    setCollectForm(prev => ({ ...prev, paidAmount: selectedSum > 0 ? String(selectedSum) : prev.paidAmount }));
  };

  const handleCollectSubmit = async (e) => {
    e.preventDefault();
    const paidNum = Number(collectForm.paidAmount) || 0;
    if (paidNum <= 0) {
      showToast('Enter a confirmed payment amount greater than 0.', 'error');
      return;
    }
    const isCash = collectForm.paymentMethod === 'Cash';
    if (!isCash && !collectForm.transactionRef.trim() && !collectForm.chequeNumber.trim()) {
      showToast('Transaction Reference or Cheque Number is required for non-cash payments.', 'error');
      return;
    }

    // Build explicit allocation amounts matching entered paidAmount FIFO across selected invoices
    let remaining = paidNum;
    const explicitAllocations = [];
    for (const item of collectAllocations) {
      if (!item.selected || remaining <= 0) continue;
      const alloc = Math.min(remaining, item.balance);
      if (alloc > 0) {
        explicitAllocations.push({ invoiceId: item.invoiceId, amount: alloc });
        remaining = Math.round((remaining - alloc) * 100) / 100;
      }
    }

    try {
      setSubmitting(true);
      const selectedBank = bankAccounts.find(b => b._id === collectForm.bankAccountId);
      const res = await api.post('/fees/collect', {
        studentId: collectStudent.studentId,
        admissionNo: collectStudent.admissionNo,
        studentName: collectStudent.studentName,
        className: collectStudent.className,
        section: collectStudent.section,
        allocations: explicitAllocations,
        paidAmount: paidNum,
        discount: Number(collectForm.discount) || 0,
        fine: Number(collectForm.fine) || 0,
        paymentMethod: collectForm.paymentMethod,
        bankAccountId: collectForm.bankAccountId || null,
        bankName: selectedBank?.bankName || collectForm.bankName,
        transactionRef: collectForm.transactionRef.trim() || collectForm.chequeNumber.trim(),
        chequeNumber: collectForm.chequeNumber.trim(),
        chequeDate: collectForm.chequeDate || null,
        paymentDate: collectForm.paymentDate,
        allowAdvanceCredit: collectForm.allowAdvanceCredit || remaining > 0,
        remarks: collectForm.remarks
      });

      if (res?.success) {
        showToast(res.message || 'Fee collected cleanly.');
        setCollectOpen(false);
        fetchDirectory();
        if (res.data?.receipt) {
          setReceiptModalData(res.data.receipt);
          setReceiptOpen(true);
        }
      }
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Collection failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openLedgerDrawer = async (row) => {
    setLedgerOpen(true);
    setLedgerLoading(true);
    setLedgerData(null);
    try {
      const res = await api.get('/fees/collect', {
        params: { ledger: '1', studentId: row.studentId, admissionNo: row.admissionNo }
      });
      if (res?.success) setLedgerData(res.data);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load student ledger', 'error');
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleConfirmReverse = async (e) => {
    e.preventDefault();
    if (!reverseTarget || !reverseReason.trim()) {
      showToast('Reversal reason is required.', 'error');
      return;
    }
    try {
      const res = await api.post(`/fees/payments/${reverseTarget.paymentId || reverseTarget._id}/reverse`, {
        reason: reverseReason.trim()
      });
      if (res?.success) {
        showToast(res.message || 'Payment reversed cleanly.');
        setReverseOpen(false);
        if (activeTab === 'receipts') fetchReceipts();
        else fetchDirectory();
        if (ledgerOpen && ledgerData?.student?._id) {
          openLedgerDrawer({ studentId: ledgerData.student._id, admissionNo: ledgerData.student.admissionNo });
        }
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Reversal failed', 'error');
    }
  };

  const uniquePrograms = useMemo(() => {
    const set = new Set(programsList.map(p => p.name).filter(Boolean));
    rows.forEach(r => {
      if (r.programName) set.add(r.programName);
      if (r.className) set.add(r.className);
    });
    return Array.from(set);
  }, [programsList, rows]);

  const exportColumns = [
    { key: 'admissionNo', label: 'Admission No' },
    { key: 'studentName', label: 'Student' },
    { key: 'programName', label: 'Program / Class' },
    { key: 'currentInvoiced', label: 'Current Billed' },
    { key: 'previousOutstanding', label: 'Prior Arrears' },
    { key: 'currentPaid', label: 'Paid (Period)' },
    { key: 'totalOutstanding', label: 'Total Outstanding' },
    { key: 'currentStatus', label: 'Status' }
  ];

  return (
    <div className="space-y-6">
      {toast && (
        <div className={`fixed top-5 right-5 z-[60] flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-bold ${
          toast.type === 'error' ? 'bg-rose-600 text-white border-rose-700' : 'bg-emerald-600 text-white border-emerald-700'
        }`}>
          {toast.type === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 tracking-tight flex items-center gap-2">
            <Wallet className="h-6 w-6 text-[#084A86]" />
            Fees Collection &amp; Counter Desk
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Period-based billing &amp; fee collection without monthly balance loss. Collect full/partial/multi-invoice payments, inspect Student Ledgers, and issue Official Receipts &amp; 3-Copy Challans.
          </p>
        </div>
        <div className="flex items-center text-xs text-zinc-400">
          <Link href="/dashboard" className="hover:text-zinc-600">Dashboard</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <Link href="/dashboard/fees" className="hover:text-zinc-600">Fees</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <span className="text-zinc-950 font-bold">Collection Desk</span>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-zinc-100 p-1 rounded-xl border border-zinc-200">
          <button
            onClick={() => setActiveTab('directory')}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'directory' ? 'bg-[#084A86] text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Student Billing &amp; Collection
          </button>
          <button
            onClick={() => setActiveTab('receipts')}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'receipts' ? 'bg-[#084A86] text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Confirmed Official Receipts
          </button>
        </div>
        <div className="text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-3.5 py-1.5 rounded-xl flex items-center gap-2">
          <Banknote className="h-4 w-4" />
          Today&apos;s Confirmed Collection: <span className="font-mono text-sm">Rs. {(summary.todaysCollection || 0).toLocaleString()}</span>
        </div>
      </div>

      {activeTab === 'directory' ? (
        <>
          {/* Authoritative KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
              <div className="text-[10px] font-bold uppercase text-zinc-500">Total Students</div>
              <div className="text-2xl font-black text-zinc-950 mt-1">{summary.totalStudents || 0}</div>
              <div className="text-[10px] text-zinc-500 mt-1">
                Paid: <strong className="text-emerald-700">{summary.fullyPaidCount || 0}</strong> • Partial: <strong className="text-amber-700">{summary.partialCount || 0}</strong>
              </div>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
              <div className="text-[10px] font-bold uppercase text-zinc-500">Total Invoiced (Filter)</div>
              <div className="text-xl font-black text-zinc-950 mt-1 font-mono">Rs. {(summary.totalInvoiced || 0).toLocaleString()}</div>
              <div className="text-[10px] text-zinc-500 mt-1">Active issued invoices</div>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
              <div className="text-[10px] font-bold uppercase text-zinc-500">Confirmed Collected</div>
              <div className="text-xl font-black text-emerald-700 mt-1 font-mono">Rs. {(summary.totalCollectedPeriod || 0).toLocaleString()}</div>
              <div className="text-[10px] text-emerald-600 mt-1">Excludes pending bank slips</div>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
              <div className="text-[10px] font-bold uppercase text-zinc-500">Outstanding (Overall)</div>
              <div className="text-xl font-black text-rose-700 mt-1 font-mono">Rs. {(summary.totalOutstandingOverall || 0).toLocaleString()}</div>
              <div className="text-[10px] text-rose-600 mt-1">
                Unpaid: <strong>{summary.unpaidCount || 0}</strong> • Overdue: <strong>{summary.overdueCount || 0}</strong>
              </div>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs col-span-2 sm:col-span-4 lg:col-span-1">
              <div className="text-[10px] font-bold uppercase text-zinc-500">No Invoice Yet</div>
              <div className="text-2xl font-black text-zinc-700 mt-1">{summary.noInvoiceCount || 0}</div>
              <Link href="/dashboard/fees/invoice" className="text-[10px] font-bold text-[#084A86] hover:underline mt-1 inline-block">
                Generate via Invoice Manager &rarr;
              </Link>
            </div>
          </div>

          {/* Complete Period Filter Bar */}
          <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={filters.search}
                  onChange={e => setFilters({ ...filters, search: e.target.value })}
                  placeholder="Search Student, Admission No, Roll No, Program..."
                  className="pl-9 h-9 text-xs border-zinc-200 rounded-xl"
                />
              </div>
              <div className="flex items-center gap-2">
                <TableExportToolbar data={rows} columns={exportColumns} title="Fee Collection Register" />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFilters({
                    billingMonth: 'ALL', sessionName: 'ALL', programName: 'ALL',
                    semesterLabel: 'ALL', section: 'ALL', status: 'ALL',
                    paymentMethod: 'ALL', dateFrom: '', dateTo: '', search: ''
                  })}
                  className="h-9 text-xs font-bold cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Reset
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-2 border-t border-zinc-100">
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
                <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Program / Class</label>
                <select
                  value={filters.programName}
                  onChange={e => setFilters({ ...filters, programName: e.target.value })}
                  className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
                >
                  <option value="ALL">All Programs</option>
                  {uniquePrograms.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Status</label>
                <select
                  value={filters.status}
                  onChange={e => setFilters({ ...filters, status: e.target.value })}
                  className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Unpaid">Unpaid</option>
                  <option value="Partial">Partial</option>
                  <option value="Overdue">Overdue</option>
                  <option value="Paid">Paid</option>
                  <option value="No Invoice">No Invoice</option>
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
                  {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">From Date</label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={e => setFilters({ ...filters, dateFrom: e.target.value })}
                  className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">To Date</label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={e => setFilters({ ...filters, dateTo: e.target.value })}
                  className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
                />
              </div>
            </div>
          </div>

          {/* Student Collection Table */}
          <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="px-4 py-3">Student &amp; Adm No</th>
                    <th className="px-4 py-3">Program &amp; Assigned Plan</th>
                    <th className="px-4 py-3 text-right">Billed (Period)</th>
                    <th className="px-4 py-3 text-right">Prior Arrears</th>
                    <th className="px-4 py-3 text-right">Paid (Period)</th>
                    <th className="px-4 py-3 text-right">Total Due</th>
                    <th className="px-4 py-3">Status &amp; Due</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loading ? (
                    <tr><td colSpan="8" className="px-4 py-12 text-center text-zinc-400">Loading billing ledger...</td></tr>
                  ) : rows.length === 0 ? (
                    <tr><td colSpan="8" className="px-4 py-12 text-center text-zinc-400">No student records match your criteria.</td></tr>
                  ) : rows.map(row => (
                    <tr key={row.studentId} className="hover:bg-blue-50/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <StudentAvatar name={row.studentName} size="xs" />
                          <div>
                            <Link href={`/dashboard/students/${row.studentId}`} className="font-bold text-zinc-950 hover:text-[#084A86] hover:underline">
                              {row.studentName}
                            </Link>
                            <div className="text-[10px] text-zinc-500 font-mono">
                              {row.admissionNo}{row.rollNo ? ` • Roll ${row.rollNo}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-zinc-900">{row.programName || row.className} ({row.section})</div>
                        <div className="text-[10px] text-zinc-500">
                          {row.sessionName}{row.assignmentName ? ` • ${row.assignmentName}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-zinc-900">
                        Rs. {(row.currentInvoiced || 0).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {row.previousOutstanding > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                            Rs. {row.previousOutstanding.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-zinc-400">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                        Rs. {(row.currentPaid || 0).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-rose-700">
                        Rs. {(row.totalOutstanding || 0).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_STYLE[row.currentStatus] || STATUS_STYLE.Unpaid}`}>
                          {row.currentStatus}
                        </span>
                        {row.dueDate && (
                          <div className="text-[10px] text-zinc-500 mt-0.5">Due: {formatDateDMY(row.dueDate)}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            onClick={() => openCollectModal(row)}
                            style={{ backgroundColor: '#084A86' }}
                            className="h-7 px-2.5 text-[10px] font-bold text-white cursor-pointer"
                          >
                            <CreditCard className="h-3 w-3 mr-1" /> Collect
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openLedgerDrawer(row)}
                            className="h-7 px-2 text-[10px] font-bold cursor-pointer"
                            title="View Full Student Financial Ledger"
                          >
                            <BookOpen className="h-3 w-3 mr-1" /> Ledger
                          </Button>
                          {row.latestInvoice && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => { setChallanSlipData(row.latestInvoice); setChallanOpen(true); }}
                              className="h-7 px-2 text-[10px] font-bold cursor-pointer"
                              title="Print / Download Fee Challan"
                            >
                              <Printer className="h-3 w-3 mr-1" /> Challan
                            </Button>
                          )}
                          {row.latestReceipt && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => { setReceiptModalData(row.latestReceipt); setReceiptOpen(true); }}
                              className="h-7 px-2 text-[10px] font-bold text-emerald-700 border-emerald-200 cursor-pointer"
                              title="Print Latest Official Receipt"
                            >
                              <ReceiptText className="h-3 w-3 mr-1" /> Receipt
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* CONFIRMED OFFICIAL RECEIPTS REGISTER */
        <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={receiptSearch}
                onChange={e => setReceiptSearch(e.target.value)}
                placeholder="Search Receipt No (REC-...), Student, Admission No, Txn Ref..."
                className="pl-9 h-9 text-xs rounded-xl"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-zinc-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Receipt No</th>
                  <th className="px-4 py-3">Student &amp; Adm No</th>
                  <th className="px-4 py-3">Linked Invoice(s)</th>
                  <th className="px-4 py-3">Method &amp; Ref</th>
                  <th className="px-4 py-3 text-right">Received Amt</th>
                  <th className="px-4 py-3">Cashier</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {receiptsLoading ? (
                  <tr><td colSpan="8" className="px-4 py-10 text-center text-zinc-400">Loading receipts...</td></tr>
                ) : receiptsList.length === 0 ? (
                  <tr><td colSpan="8" className="px-4 py-10 text-center text-zinc-400">No confirmed receipts match your search.</td></tr>
                ) : receiptsList.map(rc => (
                  <tr key={rc._id} className="hover:bg-blue-50/30">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-[#084A86]">{rc.receiptNo}</div>
                      <div className="text-[10px] text-zinc-500">{formatDateDMY(rc.paymentDate)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-zinc-950">{rc.studentName}</div>
                      <div className="text-[10px] text-zinc-500 font-mono">{rc.admissionNo} • {rc.programName}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-700">{rc.invoiceNo || 'Advance Credit'}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-zinc-900">{rc.paymentMethod}</div>
                      {rc.transactionRef && <div className="text-[10px] font-mono text-zinc-500">Ref: {rc.transactionRef}</div>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-black text-emerald-700">
                      Rs. {Number(rc.receivedAmount || 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">{rc.receivedBy}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        rc.status === 'Voided'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}>
                        {rc.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => { setReceiptModalData(rc); setReceiptOpen(true); }}
                          className="h-7 px-2 text-[10px] font-bold cursor-pointer"
                        >
                          <Printer className="h-3 w-3 mr-1" /> Print
                        </Button>
                        {rc.status === 'Issued' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setReverseTarget(rc);
                              setReverseReason('');
                              setReverseOpen(true);
                            }}
                            className="h-7 px-2 text-[10px] font-bold text-rose-700 border-rose-200 hover:bg-rose-50 cursor-pointer"
                            title="Reverse Payment (Admin / Finance Manager)"
                          >
                            <Undo2 className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* COLLECT PAYMENT MODAL (FULL / PARTIAL / MULTI-INVOICE)    */}
      {/* ========================================================= */}
      {collectOpen && collectStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 bg-[#084A86] text-white sticky top-0 z-10">
              <div>
                <h2 className="text-base font-bold">Collect Confirmed Fee Payment</h2>
                <p className="text-[11px] text-blue-100">
                  {collectStudent.studentName} ({collectStudent.admissionNo}) • {collectStudent.programName || collectStudent.className}
                </p>
              </div>
              <button onClick={() => setCollectOpen(false)} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCollectSubmit} className="p-6 space-y-4 text-xs">
              {/* Open Unpaid/Partial Invoices Allocation Selector */}
              <div className="border border-zinc-200 rounded-xl p-4 bg-zinc-50/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase text-[11px] text-zinc-700">
                    Open Unpaid / Partial Invoices ({collectAllocations.length})
                  </span>
                  <span className="font-mono font-bold text-rose-700">
                    Total Open: Rs. {(collectStudent.totalOutstanding || 0).toLocaleString()}
                  </span>
                </div>

                {collectAllocations.length === 0 ? (
                  <p className="text-zinc-500 text-xs">
                    No open invoices currently exist. Enable Advance Credit below to collect into Student Advance Credit.
                  </p>
                ) : (
                  <div className="max-h-40 overflow-y-auto divide-y divide-zinc-200 bg-white border border-zinc-200 rounded-lg">
                    {collectAllocations.map(inv => (
                      <label key={inv.invoiceId} className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-blue-50/40">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={inv.selected}
                            onChange={() => toggleInvoiceSelection(inv.invoiceId)}
                          />
                          <div>
                            <div className="font-mono font-bold text-[#084A86]">{inv.invoiceNo}</div>
                            <div className="text-[10px] text-zinc-500">Period: {inv.billingMonth}</div>
                          </div>
                        </div>
                        <div className="font-mono font-bold text-rose-700">
                          Due: Rs. {inv.balance.toLocaleString()}
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Confirmed Paid Amount (Rs.) *</label>
                  <Input
                    type="number"
                    min="1"
                    required
                    value={collectForm.paidAmount}
                    onChange={e => setCollectForm({ ...collectForm, paidAmount: e.target.value })}
                    className="h-10 text-sm font-mono font-black text-emerald-700"
                  />
                </div>
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Payment Method *</label>
                  <select
                    value={collectForm.paymentMethod}
                    onChange={e => setCollectForm({ ...collectForm, paymentMethod: e.target.value })}
                    className="w-full h-10 border border-zinc-200 rounded-xl px-3 bg-white font-semibold"
                  >
                    {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Payment Date *</label>
                  <Input
                    type="date"
                    value={collectForm.paymentDate}
                    onChange={e => setCollectForm({ ...collectForm, paymentDate: e.target.value })}
                    className="h-10 text-xs"
                  />
                </div>
              </div>

              {collectForm.paymentMethod !== 'Cash' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-blue-50/50 border border-blue-100 rounded-xl p-3">
                  <div>
                    <label className="font-bold text-zinc-700 block mb-1">Deposit / Bank Account</label>
                    <select
                      value={collectForm.bankAccountId}
                      onChange={e => setCollectForm({ ...collectForm, bankAccountId: e.target.value })}
                      className="w-full h-9 border border-zinc-200 rounded-lg px-2 bg-white"
                    >
                      <option value="">-- Optional Accounts Ledger Sync --</option>
                      {bankAccounts.map(b => (
                        <option key={b._id} value={b._id}>{b.bankName} — {b.accountTitle}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-zinc-700 block mb-1">Transaction / Slip Ref No *</label>
                    <Input
                      required
                      value={collectForm.transactionRef}
                      onChange={e => setCollectForm({ ...collectForm, transactionRef: e.target.value })}
                      placeholder="Unique Bank / Wallet Txn ID"
                      className="h-9 text-xs font-mono bg-white"
                    />
                  </div>
                  {collectForm.paymentMethod === 'Cheque' && (
                    <>
                      <div>
                        <label className="font-bold text-zinc-700 block mb-1">Cheque Number</label>
                        <Input
                          value={collectForm.chequeNumber}
                          onChange={e => setCollectForm({ ...collectForm, chequeNumber: e.target.value })}
                          className="h-9 text-xs font-mono bg-white"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-zinc-700 block mb-1">Cheque Date</label>
                        <Input
                          type="date"
                          value={collectForm.chequeDate}
                          onChange={e => setCollectForm({ ...collectForm, chequeDate: e.target.value })}
                          className="h-9 text-xs bg-white"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Remarks / Counter Note</label>
                  <Input
                    value={collectForm.remarks}
                    onChange={e => setCollectForm({ ...collectForm, remarks: e.target.value })}
                    placeholder="e.g. Received from guardian at counter"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 font-medium text-zinc-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={collectForm.allowAdvanceCredit}
                      onChange={e => setCollectForm({ ...collectForm, allowAdvanceCredit: e.target.checked })}
                    />
                    Keep excess amount as Student Advance Credit
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200">
                <Button type="button" variant="ghost" onClick={() => setCollectOpen(false)} className="text-xs cursor-pointer">Cancel</Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: '#084A86' }}
                  className="text-white text-xs font-bold px-5 h-10 rounded-xl cursor-pointer"
                >
                  {submitting ? 'Recording...' : 'Confirm & Issue Official Receipt'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* STUDENT FINANCIAL LEDGER & HISTORY MODAL                  */}
      {/* ========================================================= */}
      {ledgerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 bg-[#084A86] text-white shrink-0">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <History className="h-4 w-4" />
                  Student Authoritative Financial Ledger
                </h2>
                {ledgerData?.student && (
                  <p className="text-[11px] text-blue-100">
                    {ledgerData.student.fullName || ledgerData.student.firstName} ({ledgerData.student.admissionNo}) • {ledgerData.student.programName || ledgerData.student.className}
                  </p>
                )}
              </div>
              <button onClick={() => setLedgerOpen(false)} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              {ledgerLoading || !ledgerData ? (
                <div className="py-16 text-center text-zinc-400">Reconciling authoritative financial ledger...</div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                    <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase text-zinc-500">Assigned Plan</div>
                      <div className="text-sm font-black font-mono mt-0.5">Rs. {(ledgerData.summary?.totalAssignedFees || 0).toLocaleString()}</div>
                    </div>
                    <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase text-zinc-500">Total Billed</div>
                      <div className="text-sm font-black font-mono mt-0.5">Rs. {(ledgerData.summary?.totalNetPayable || 0).toLocaleString()}</div>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase text-emerald-700">Confirmed Paid</div>
                      <div className="text-sm font-black font-mono text-emerald-800 mt-0.5">Rs. {(ledgerData.summary?.totalPaid || 0).toLocaleString()}</div>
                    </div>
                    <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase text-rose-700">Outstanding Bal</div>
                      <div className="text-sm font-black font-mono text-rose-800 mt-0.5">Rs. {(ledgerData.summary?.totalOutstanding || 0).toLocaleString()}</div>
                    </div>
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase text-blue-700">Discounts Given</div>
                      <div className="text-sm font-black font-mono text-blue-800 mt-0.5">Rs. {(ledgerData.summary?.totalDiscounts || 0).toLocaleString()}</div>
                    </div>
                    <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase text-indigo-700">Advance Credit</div>
                      <div className="text-sm font-black font-mono text-indigo-800 mt-0.5">Rs. {(ledgerData.summary?.availableAdvanceCredit || 0).toLocaleString()}</div>
                    </div>
                  </div>

                  {/* Chronological Debit / Credit Ledger */}
                  <div className="border border-zinc-200 rounded-xl overflow-hidden">
                    <div className="bg-zinc-100 px-4 py-2 font-bold text-zinc-700 uppercase text-[10px]">
                      Chronological Statement of Account (Debit − Credit = Running Balance)
                    </div>
                    <table className="w-full text-xs">
                      <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-500">
                        <tr>
                          <th className="px-3 py-2 text-left">Date</th>
                          <th className="px-3 py-2 text-left">Entry No / Type</th>
                          <th className="px-3 py-2 text-left">Description</th>
                          <th className="px-3 py-2 text-right">Debit (+)</th>
                          <th className="px-3 py-2 text-right">Credit (−)</th>
                          <th className="px-3 py-2 text-right">Running Bal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {(ledgerData.ledger || []).length === 0 ? (
                          <tr><td colSpan="6" className="px-4 py-8 text-center text-zinc-400">No ledger movements found.</td></tr>
                        ) : (ledgerData.ledger || []).map(item => (
                          <tr key={item._id} className="hover:bg-zinc-50">
                            <td className="px-3 py-2 whitespace-nowrap text-zinc-600">{formatDateDMY(item.entryDate)}</td>
                            <td className="px-3 py-2">
                              <span className="font-mono font-bold text-[#084A86]">{item.entryNo}</span>
                              <div className="text-[10px] text-zinc-500">{item.entryType}</div>
                            </td>
                            <td className="px-3 py-2 text-zinc-800">{item.description}</td>
                            <td className="px-3 py-2 text-right font-mono text-rose-700">
                              {item.debit > 0 ? `Rs. ${Number(item.debit).toLocaleString()}` : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-emerald-700">
                              {item.credit > 0 ? `Rs. ${Number(item.credit).toLocaleString()}` : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-zinc-950">
                              Rs. {Number(item.runningBalance || 0).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Verified Official Receipts for Student */}
                  {(ledgerData.receipts || []).length > 0 && (
                    <div className="border border-zinc-200 rounded-xl overflow-hidden">
                      <div className="bg-emerald-50 px-4 py-2 font-bold text-emerald-800 uppercase text-[10px]">
                        Official Issued Receipts
                      </div>
                      <div className="divide-y divide-zinc-100">
                        {ledgerData.receipts.map(rc => (
                          <div key={rc._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                            <div>
                              <span className="font-mono font-bold text-[#084A86]">{rc.receiptNo}</span>
                              <span className="text-zinc-500 ml-2">{formatDateDMY(rc.paymentDate)} • {rc.paymentMethod}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-emerald-700">Rs. {Number(rc.receivedAmount).toLocaleString()}</span>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => { setReceiptModalData(rc); setReceiptOpen(true); }}
                                className="h-7 px-2 text-[10px] font-bold cursor-pointer"
                              >
                                <Printer className="h-3 w-3 mr-1" /> Print Receipt
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REVERSE CONFIRMED PAYMENT MODAL */}
      {reverseOpen && reverseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 bg-rose-700 text-white">
              <h3 className="text-sm font-bold">Reverse Receipt {reverseTarget.receiptNo}</h3>
              <button onClick={() => setReverseOpen(false)} className="p-1 rounded hover:bg-white/15 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmReverse} className="p-5 space-y-4 text-xs">
              <p className="text-zinc-600">
                Reversing receipt <strong>{reverseTarget.receiptNo}</strong> (Rs. {Number(reverseTarget.receivedAmount || 0).toLocaleString()}) will void the receipt, restore the linked invoice balance, void the synced Accounts Income entry, and log a Reversal debit in the Student Financial Ledger.
              </p>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Reversal Reason *</label>
                <Input
                  required
                  value={reverseReason}
                  onChange={e => setReverseReason(e.target.value)}
                  placeholder="e.g. Cheque bounced / Duplicate entry correction"
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200">
                <Button type="button" variant="ghost" onClick={() => setReverseOpen(false)} className="text-xs cursor-pointer">Cancel</Button>
                <Button type="submit" className="bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer">
                  Confirm Payment Reversal
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3-Copy Demand Challan Modal */}
      <ThreeCopyFeeSlipModal
        isOpen={challanOpen}
        onClose={() => setChallanOpen(false)}
        slipData={challanSlipData}
        schoolSetting={schoolSetting}
      />

      {/* Official Confirmed Payment Receipt Modal */}
      <OfficialReceiptModal
        isOpen={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        receiptData={receiptModalData}
        schoolSetting={schoolSetting}
      />
    </div>
  );
}
