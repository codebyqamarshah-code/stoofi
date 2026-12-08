'use client';

import { formatDateDMY } from '@/lib/utils';
import Link from 'next/link';
import React, { useState, useEffect, useCallback } from 'react';
import {
  ChevronRight,
  Search,
  RotateCcw,
  Building,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  Trash2,
  X,
  ReceiptText,
  Undo2,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';
import TableExportToolbar from '@/components/ui/TableExportToolbar';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import StudentAvatar from '@/components/student/StudentAvatar';
import OfficialReceiptModal from '@/components/fees/OfficialReceiptModal';

const STATUS_BADGE = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  Reversed: 'bg-zinc-200 text-zinc-700 border-zinc-300'
};

export default function BankPaymentPage() {
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({
    pendingCount: 0,
    pendingAmount: 0,
    approvedCount: 0,
    approvedAmount: 0,
    rejectedCount: 0,
    reversedCount: 0
  });
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [schoolSetting, setSchoolSetting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const [filters, setFilters] = useState({
    class: 'ALL',
    status: 'ALL',
    dateFrom: '',
    dateTo: '',
    search: ''
  });

  // Submit Pending Deposit Modal
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addStudentInvoices, setAddStudentInvoices] = useState([]);
  const [addForm, setAddForm] = useState({
    studentId: '',
    studentName: '',
    admissionNo: '',
    className: '',
    section: 'A',
    invoiceId: '',
    amount: '',
    transactionId: '',
    bankName: 'Meezan Bank Ltd',
    bankAccountId: '',
    date: new Date().toISOString().split('T')[0],
    note: ''
  });

  // Review / Verify Deposit Modal
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [selectedBp, setSelectedBp] = useState(null);
  const [verifyInvoices, setVerifyInvoices] = useState([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [allocateAsAdvance, setAllocateAsAdvance] = useState(false);
  const [selectedBankAccId, setSelectedBankAccId] = useState('');
  const [actionMode, setActionMode] = useState('approve'); // 'approve' | 'reject' | 'reverse'
  const [reasonText, setReasonText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Official Receipt Modal
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptData, setReceiptData] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    const loadRefs = async () => {
      const [clsRes, stuRes, bankRes, setRes] = await Promise.all([
        api.get('/class').catch(() => null),
        api.get('/student?limit=1500').catch(() => null),
        api.get('/accounts/banks').catch(() => null),
        api.get('/setting').catch(() => null)
      ]);
      if (clsRes?.success && Array.isArray(clsRes.data)) setClasses(clsRes.data);
      if (stuRes?.success && Array.isArray(stuRes.data)) setStudents(stuRes.data);
      if (bankRes?.success && Array.isArray(bankRes.data)) setBankAccounts(bankRes.data);
      if (setRes?.success) setSchoolSetting(setRes.data);
    };
    loadRefs();
  }, []);

  const fetchBankPayments = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/bank-payment', { params: filters });
      if (res?.success) {
        setRecords(res.data || []);
        if (res.summary) setSummary(res.summary);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load bank payments', 'error');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    const t = setTimeout(() => fetchBankPayments(), 200);
    return () => clearTimeout(t);
  }, [fetchBankPayments]);

  const handleSelectAddStudent = async (stuId) => {
    const stu = students.find(s => s._id === stuId);
    if (!stu) {
      setAddStudentInvoices([]);
      return;
    }
    const fullName = stu.fullName || `${stu.firstName || ''} ${stu.lastName || ''}`.trim();
    setAddForm(prev => ({
      ...prev,
      studentId: stu._id,
      studentName: fullName,
      admissionNo: stu.admissionNo || '',
      className: stu.className || '',
      section: stu.section || 'A',
      invoiceId: ''
    }));
    const invRes = await api.get('/fees-invoice', { params: { studentId: stu._id, limit: 30 } }).catch(() => null);
    if (invRes?.success && Array.isArray(invRes.data)) {
      setAddStudentInvoices(invRes.data.filter(i => i.status !== 'Cancelled' && i.status !== 'Draft' && Number(i.balance) > 0));
    }
  };

  const handleCreatePending = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const res = await api.post('/bank-payment', addForm);
      if (res?.success) {
        showToast(res.message || 'Pending deposit slip recorded.');
        setIsAddOpen(false);
        fetchBankPayments();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to record deposit slip', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openVerificationModal = async (bp, mode = 'approve') => {
    setSelectedBp(bp);
    setActionMode(mode);
    setReasonText('');
    setSelectedBankAccId(bp.bankAccountId || '');
    setSelectedInvoiceId(bp.invoiceId?._id || bp.invoiceId || '');
    setAllocateAsAdvance(false);
    setVerifyOpen(true);

    try {
      const res = await api.get('/fees-invoice', {
        params: bp.studentId ? { studentId: bp.studentId, limit: 30 } : { admissionNo: bp.admissionNo, limit: 30 }
      });
      if (res?.success && Array.isArray(res.data)) {
        const openInvs = res.data.filter(i => i.status !== 'Cancelled' && i.status !== 'Draft' && Number(i.balance) > 0);
        setVerifyInvoices(openInvs);
        if (bp.invoiceId?._id || bp.invoiceId) {
          setSelectedInvoiceId(bp.invoiceId?._id || bp.invoiceId);
        } else if (openInvs.length > 0) {
          // Match same period invoice first; do NOT randomly pick an unrelated future invoice!
          const sameMonthInv = openInvs.find(i => i.billingMonth && bp.billingMonth && i.billingMonth === bp.billingMonth);
          if (sameMonthInv) {
            setSelectedInvoiceId(sameMonthInv._id);
          } else {
            setSelectedInvoiceId(openInvs[0]._id);
          }
        } else {
          setAllocateAsAdvance(true);
        }
      }
    } catch (_) {}
  };

  const handleSubmitVerification = async (e) => {
    e.preventDefault();
    if (!selectedBp) return;

    if ((actionMode === 'reject' || actionMode === 'reverse') && !reasonText.trim()) {
      showToast(`Please provide a ${actionMode === 'reject' ? 'rejection' : 'reversal'} reason.`, 'error');
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.put(`/bank-payment/${selectedBp._id}`, {
        action: actionMode,
        invoiceId: allocateAsAdvance ? null : (selectedInvoiceId || null),
        allocateAsAdvanceCredit: allocateAsAdvance,
        bankAccountId: selectedBankAccId || null,
        rejectionReason: actionMode === 'reject' ? reasonText.trim() : '',
        reversalReason: actionMode === 'reverse' ? reasonText.trim() : ''
      });

      if (res?.success) {
        showToast(res.message || 'Bank payment updated.');
        setVerifyOpen(false);
        fetchBankPayments();
        if (actionMode === 'approve' && res.data?.receipt) {
          setReceiptData(res.data.receipt);
          setReceiptOpen(true);
        }
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Verification action failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUnverified = async (bp) => {
    if (!confirm(`Delete unverified (${bp.status}) deposit slip ref ${bp.transactionId}?`)) return;
    try {
      const res = await api.delete(`/bank-payment/${bp._id}`);
      if (res?.success) {
        showToast('Unverified slip deleted.');
        fetchBankPayments();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Cannot delete record', 'error');
    }
  };

  const exportColumns = [
    { key: 'studentName', label: 'Student' },
    { key: 'admissionNo', label: 'Adm No' },
    { key: 'bankName', label: 'Bank' },
    { key: 'transactionId', label: 'Txn Ref' },
    { key: 'amount', label: 'Amount (Rs.)' },
    { key: 'allocationStatus', label: 'Allocation' },
    { key: 'receiptNo', label: 'Receipt No' },
    { key: 'status', label: 'Verification Status' }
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
            <Building className="h-6 w-6 text-[#084A86]" />
            Bank Deposit Verification &amp; Reconciliation
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Verify pending bank slips before issuing receipts or counting revenue. Approve with explicit invoice allocation or Advance Credit, or reject/reverse safely without altering unrelated periods.
          </p>
        </div>
        <div className="flex items-center text-xs text-zinc-400">
          <Link href="/dashboard" className="hover:text-zinc-600">Dashboard</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <Link href="/dashboard/fees" className="hover:text-zinc-600">Fees</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <span className="text-zinc-950 font-bold">Bank Verification</span>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-amber-700">Pending Verification</div>
          <div className="text-2xl font-black text-zinc-950 mt-1">{summary.pendingCount || 0}</div>
          <div className="text-xs font-mono text-amber-700 mt-0.5">Rs. {(summary.pendingAmount || 0).toLocaleString()} (Not counted in revenue)</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-emerald-700">Verified &amp; Approved</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{summary.approvedCount || 0}</div>
          <div className="text-xs font-mono text-zinc-600 mt-0.5">Rs. {(summary.approvedAmount || 0).toLocaleString()}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-rose-700">Rejected Slips</div>
          <div className="text-2xl font-black text-rose-700 mt-1">{summary.rejectedCount || 0}</div>
          <div className="text-[11px] text-zinc-500 mt-0.5">Audit-retained with reasons</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-zinc-600">Reversed Entries</div>
          <div className="text-2xl font-black text-zinc-800 mt-1">{summary.reversedCount || 0}</div>
          <div className="text-[11px] text-zinc-500 mt-0.5">Balances safely restored</div>
        </div>
      </div>

      {/* Filters & Submit */}
      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={filters.search}
              onChange={e => setFilters({ ...filters, search: e.target.value })}
              placeholder="Search Student, Admission No, Bank, Txn Ref, Receipt..."
              className="pl-9 h-9 text-xs rounded-xl"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TableExportToolbar data={records} columns={exportColumns} title="Bank Payments Verification Log" />
            <Button
              onClick={() => {
                setAddForm({
                  studentId: '', studentName: '', admissionNo: '', className: '', section: 'A',
                  invoiceId: '', amount: '', transactionId: '', bankName: 'Meezan Bank Ltd',
                  bankAccountId: '', date: new Date().toISOString().split('T')[0], note: ''
                });
                setAddStudentInvoices([]);
                setIsAddOpen(true);
              }}
              style={{ backgroundColor: '#084A86' }}
              className="text-white text-xs font-bold h-9 px-4 rounded-xl cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" /> Submit Bank Deposit Slip
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-zinc-100">
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Verification Status</label>
            <select
              value={filters.status}
              onChange={e => setFilters({ ...filters, status: e.target.value })}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="Pending">Pending Verification</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Reversed">Reversed</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Program / Class</label>
            <select
              value={filters.class}
              onChange={e => setFilters({ ...filters, class: e.target.value })}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
            >
              <option value="ALL">All Classes</option>
              {classes.map(c => <option key={c._id} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">From</label>
            <input type="date" value={filters.dateFrom} onChange={e => setFilters({ ...filters, dateFrom: e.target.value })} className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2" />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">To</label>
            <input type="date" value={filters.dateTo} onChange={e => setFilters({ ...filters, dateTo: e.target.value })} className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2" />
          </div>
          <div className="flex items-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFilters({ class: 'ALL', status: 'ALL', dateFrom: '', dateTo: '', search: '' })}
              className="h-8 text-xs w-full cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Reset Filters
            </Button>
          </div>
        </div>
      </div>

      {/* Records Table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 uppercase text-[10px] font-bold">
              <tr>
                <th className="px-4 py-3">Date &amp; Ref</th>
                <th className="px-4 py-3">Student &amp; Adm No</th>
                <th className="px-4 py-3">Bank &amp; Period</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Allocation &amp; Receipt</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr><td colSpan="7" className="px-4 py-12 text-center text-zinc-400">Loading bank deposit slips...</td></tr>
              ) : records.length === 0 ? (
                <tr><td colSpan="7" className="px-4 py-12 text-center text-zinc-400">No bank deposits match filters.</td></tr>
              ) : records.map(bp => (
                <tr key={bp._id} className="hover:bg-blue-50/30">
                  <td className="px-4 py-3">
                    <div className="font-mono font-bold text-[#084A86]">Ref: {bp.transactionId || 'N/A'}</div>
                    <div className="text-[10px] text-zinc-500">{formatDateDMY(bp.date || bp.createdAt)}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <StudentAvatar name={bp.studentName} size="xs" />
                      <div>
                        <div className="font-bold text-zinc-950">{bp.studentName}</div>
                        <div className="text-[10px] text-zinc-500 font-mono">{bp.admissionNo} • {bp.className}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-zinc-900">{bp.bankName}</div>
                    <div className="text-[10px] text-zinc-500">Period: {bp.billingMonth || '—'}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-black text-zinc-950">
                    Rs. {Number(bp.amount || 0).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-zinc-800">{bp.allocationStatus || 'Unallocated'}</div>
                    {bp.invoiceNo && <div className="text-[10px] font-mono text-zinc-500">Inv: {bp.invoiceNo}</div>}
                    {bp.receiptNo && <div className="text-[10px] font-mono text-emerald-700 font-bold">Rcpt: {bp.receiptNo}</div>}
                    {bp.rejectionReason && <div className="text-[10px] text-rose-600">Rejected: {bp.rejectionReason}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_BADGE[bp.status] || STATUS_BADGE.Pending}`}>
                      {bp.status}
                    </span>
                    {bp.verifiedByName && (
                      <div className="text-[10px] text-zinc-400 mt-0.5">By {bp.verifiedByName}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {bp.status === 'Pending' && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => openVerificationModal(bp, 'approve')}
                            className="h-7 px-2.5 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                          >
                            <CheckCircle2 className="h-3 w-3 mr-1" /> Verify &amp; Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openVerificationModal(bp, 'reject')}
                            className="h-7 px-2 text-[10px] font-bold text-rose-700 border-rose-200 cursor-pointer"
                          >
                            <XCircle className="h-3 w-3 mr-1" /> Reject
                          </Button>
                        </>
                      )}
                      {bp.status === 'Approved' && (
                        <>
                          {bp.receiptId && typeof bp.receiptId === 'object' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => { setReceiptData(bp.receiptId); setReceiptOpen(true); }}
                              className="h-7 px-2 text-[10px] font-bold text-emerald-700 border-emerald-200 cursor-pointer"
                            >
                              <ReceiptText className="h-3 w-3 mr-1" /> Receipt
                            </Button>
                          )}
                          {!bp.allocationStatus?.includes('Historical') && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openVerificationModal(bp, 'reverse')}
                              className="h-7 px-2 text-[10px] font-bold text-rose-700 border-rose-200 cursor-pointer"
                              title="Reverse Approved Deposit"
                            >
                              <Undo2 className="h-3 w-3" />
                            </Button>
                          )}
                        </>
                      )}
                      {(bp.status === 'Pending' || bp.status === 'Rejected') && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDeleteUnverified(bp)}
                          className="h-7 px-2 text-[10px] text-rose-600 border-rose-200 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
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

      {/* ADD PENDING BANK DEPOSIT MODAL */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 bg-[#084A86] text-white">
              <div>
                <h2 className="text-base font-bold">Submit Bank Deposit Slip (Pending Verification)</h2>
                <p className="text-[11px] text-blue-100">Slips remain Pending until Finance verifies statement clearance.</p>
              </div>
              <button onClick={() => setIsAddOpen(false)} className="p-1.5 rounded hover:bg-white/15 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreatePending} className="p-6 space-y-4 text-xs">
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Student *</label>
                <select
                  required
                  value={addForm.studentId}
                  onChange={e => handleSelectAddStudent(e.target.value)}
                  className="w-full h-10 border border-zinc-200 rounded-xl px-3 bg-white font-medium"
                >
                  <option value="">-- Select Student --</option>
                  {students.map(s => (
                    <option key={s._id} value={s._id}>
                      {s.fullName || `${s.firstName} ${s.lastName}`} ({s.admissionNo} — {s.className})
                    </option>
                  ))}
                </select>
              </div>
              {addStudentInvoices.length > 0 && (
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Link Target Invoice (Optional)</label>
                  <select
                    value={addForm.invoiceId}
                    onChange={e => setAddForm({ ...addForm, invoiceId: e.target.value })}
                    className="w-full h-9 border border-zinc-200 rounded-lg px-2 bg-white"
                  >
                    <option value="">Decide during verification / Advance Credit</option>
                    {addStudentInvoices.map(i => (
                      <option key={i._id} value={i._id}>
                        {i.invoiceNo || i.challanNo} ({i.billingMonth}) — Bal Rs. {Number(i.balance).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Deposited Amount (Rs.) *</label>
                  <Input type="number" min="1" required value={addForm.amount} onChange={e => setAddForm({ ...addForm, amount: e.target.value })} className="h-9 font-mono" />
                </div>
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Unique Txn / Slip Ref ID *</label>
                  <Input required value={addForm.transactionId} onChange={e => setAddForm({ ...addForm, transactionId: e.target.value })} placeholder="e.g. TXN-2026-9910" className="h-9 font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Bank Name</label>
                  <Input value={addForm.bankName} onChange={e => setAddForm({ ...addForm, bankName: e.target.value })} className="h-9" />
                </div>
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Deposit Date</label>
                  <Input type="date" value={addForm.date} onChange={e => setAddForm({ ...addForm, date: e.target.value })} className="h-9" />
                </div>
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Slip / Remarks</label>
                <Input value={addForm.note} onChange={e => setAddForm({ ...addForm, note: e.target.value })} placeholder="Branch / slip notes..." className="h-9" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200">
                <Button type="button" variant="ghost" onClick={() => setIsAddOpen(false)} className="text-xs cursor-pointer">Cancel</Button>
                <Button type="submit" disabled={submitting} style={{ backgroundColor: '#084A86' }} className="text-white text-xs font-bold cursor-pointer">
                  {submitting ? 'Submitting...' : 'Submit as Pending Verification'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VERIFY / REJECT / REVERSE MODAL */}
      {verifyOpen && selectedBp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className={`flex items-center justify-between px-6 py-4 text-white ${
              actionMode === 'approve' ? 'bg-emerald-700' : 'bg-rose-700'
            }`}>
              <div>
                <h2 className="text-base font-bold capitalize">{actionMode} Bank Deposit Slip</h2>
                <p className="text-[11px] opacity-90">{selectedBp.studentName} ({selectedBp.admissionNo}) — Rs. {Number(selectedBp.amount).toLocaleString()}</p>
              </div>
              <button onClick={() => setVerifyOpen(false)} className="p-1.5 rounded hover:bg-white/15 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>

            <form onSubmit={handleSubmitVerification} className="p-6 space-y-4 text-xs">
              <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3 space-y-1">
                <div><strong>Bank:</strong> {selectedBp.bankName} • <strong>Ref:</strong> <span className="font-mono">{selectedBp.transactionId}</span></div>
                <div><strong>Deposit Date:</strong> {formatDateDMY(selectedBp.date || selectedBp.createdAt)} • <strong>Period:</strong> {selectedBp.billingMonth || '—'}</div>
              </div>

              {actionMode === 'approve' ? (
                <>
                  <div>
                    <label className="font-bold text-zinc-700 block mb-1">Allocate Deposit To Invoice</label>
                    <select
                      disabled={allocateAsAdvance}
                      value={selectedInvoiceId}
                      onChange={e => setSelectedInvoiceId(e.target.value)}
                      className="w-full h-10 border border-zinc-200 rounded-xl px-3 bg-white font-medium disabled:bg-zinc-100"
                    >
                      <option value="">-- Choose Open Invoice --</option>
                      {verifyInvoices.map(inv => (
                        <option key={inv._id} value={inv._id}>
                          {inv.invoiceNo || inv.challanNo} ({inv.billingMonth}) — Open Bal: Rs. {Number(inv.balance).toLocaleString()}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-center gap-2 font-semibold text-zinc-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allocateAsAdvance}
                      onChange={e => setAllocateAsAdvance(e.target.checked)}
                    />
                    Do not modify unrelated invoices — record excess/full amount as Student Advance Credit
                  </label>

                  <div>
                    <label className="font-bold text-zinc-700 block mb-1">College Receiving Bank Account</label>
                    <select
                      value={selectedBankAccId}
                      onChange={e => setSelectedBankAccId(e.target.value)}
                      className="w-full h-9 border border-zinc-200 rounded-lg px-2 bg-white"
                    >
                      <option value="">-- Default Bank Matching &quot;{selectedBp.bankName}&quot; --</option>
                      {bankAccounts.map(b => (
                        <option key={b._id} value={b._id}>{b.bankName} — {b.accountTitle}</option>
                      ))}
                    </select>
                  </div>
                </>
              ) : (
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">
                    {actionMode === 'reject' ? 'Rejection Reason (Mandatory) *' : 'Reversal Reason (Mandatory) *'}
                  </label>
                  <Input
                    required
                    value={reasonText}
                    onChange={e => setReasonText(e.target.value)}
                    placeholder={actionMode === 'reject' ? 'e.g. Slip unreadable / Ref not found in bank statement' : 'e.g. Cheque returned / Bank reversed entry'}
                    className="h-10 text-xs"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200">
                <Button type="button" variant="ghost" onClick={() => setVerifyOpen(false)} className="text-xs cursor-pointer">Cancel</Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className={`text-white text-xs font-bold cursor-pointer ${
                    actionMode === 'approve' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-rose-700 hover:bg-rose-800'
                  }`}
                >
                  {submitting ? 'Processing...' : actionMode === 'approve' ? 'Approve & Issue Official Receipt' : `Confirm ${actionMode}`}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Confirmed Receipt Modal */}
      <OfficialReceiptModal
        isOpen={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        receiptData={receiptData}
        schoolSetting={schoolSetting}
      />
    </div>
  );
}
