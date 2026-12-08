'use client';

import { formatDateDMY } from '@/lib/utils';
import Link from 'next/link';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ChevronRight,
  Search,
  Plus,
  Edit,
  Trash2,
  Printer,
  FileText,
  CheckCircle2,
  AlertCircle,
  Clock,
  X,
  Zap,
  Ban,
  Percent,
  ReceiptText,
  Sparkles,
  RotateCcw,
  ChevronLeft,
  DollarSign
} from 'lucide-react';
import api from '@/services/api';
import TableExportToolbar from '@/components/ui/TableExportToolbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import ThreeCopyFeeSlipModal from '@/components/fees/ThreeCopyFeeSlipModal';
import OfficialReceiptModal from '@/components/fees/OfficialReceiptModal';
import StudentAvatar from '@/components/student/StudentAvatar';

const STATUS_BADGE = {
  Draft: 'bg-zinc-100 text-zinc-700 border-zinc-300',
  Unpaid: 'bg-rose-50 text-rose-700 border-rose-200',
  Partial: 'bg-amber-50 text-amber-800 border-amber-200',
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Overdue: 'bg-red-100 text-red-800 border-red-300',
  Cancelled: 'bg-zinc-200 text-zinc-500 border-zinc-300 line-through'
};

const CURRENT_YM = (() => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
})();

export default function FeesInvoicePage() {
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({ totalBilled: 0, totalPaid: 0, totalBalance: 0, activeCount: 0 });
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Filters & pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [billingMonthFilter, setBillingMonthFilter] = useState('ALL');
  const [programFilter, setProgramFilter] = useState('ALL');
  const [sessionFilter, setSessionFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  // Reference datasets
  const [studentsList, setStudentsList] = useState([]);
  const [feeTypes, setFeeTypes] = useState([]);
  const [programsList, setProgramsList] = useState([]);
  const [sessionsList, setSessionsList] = useState([]);
  const [schoolSetting, setSchoolSetting] = useState(null);

  // Modals
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const [isAdjustOpen, setIsAdjustOpen] = useState(false);
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isChallanOpen, setIsChallanOpen] = useState(false);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);

  const [editingInvoice, setEditingInvoice] = useState(null);
  const [selectedSlip, setSelectedSlip] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [studentPreviousArrears, setStudentPreviousArrears] = useState(0);

  // Manual Multi-Line-Item Builder Form
  const [formData, setFormData] = useState({
    studentId: '',
    student: '',
    admissionNo: '',
    className: '',
    programName: '',
    sessionName: '',
    section: 'A',
    billingMonth: CURRENT_YM,
    billingFrequency: 'Monthly',
    date: new Date().toISOString().split('T')[0],
    dueDate: '',
    feeItems: [{ feeTypeId: '', head: 'Monthly Tuition Fee', amount: 8000, isRecurring: true }],
    approvedDiscount: 0,
    discountReason: '',
    applicableFine: 0,
    fineReason: '',
    paid: 0,
    paymentMethod: 'Cash',
    isDraft: false,
    note: ''
  });

  // Bulk / Structured Generator Form
  const [genForm, setGenForm] = useState({
    generationMode: 'Monthly',
    billingMonth: CURRENT_YM,
    issueDate: new Date().toISOString().split('T')[0],
    dueDate: '',
    programName: 'ALL',
    sessionName: 'ALL',
    className: 'ALL',
    studentId: '',
    semesterLabel: '',
    includeOneTime: false,
    isDraft: false,
    note: ''
  });
  const [genPreview, setGenPreview] = useState([]);
  const [genSummary, setGenSummary] = useState({ eligible: 0, alreadyGenerated: 0, estimatedTotal: 0 });
  const [genLoading, setGenLoading] = useState(false);

  // Adjustment (Discount / Scholarship / Fine / FineWaiver) Form
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustForm, setAdjustForm] = useState({
    itemType: 'Discount',
    discountType: 'Fixed',
    amount: '',
    reason: ''
  });

  // Cancel Modal Form
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  };

  const fetchInvoices = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/fees-invoice', {
        params: {
          page,
          limit: 15,
          search,
          status: statusFilter,
          billingMonth: billingMonthFilter,
          programName: programFilter,
          sessionName: sessionFilter,
          dateFrom,
          dateTo
        }
      });
      if (res?.success) {
        setRecords(res.data || []);
        if (res.summary) setSummary(res.summary);
        if (res.pagination) {
          setTotalPages(res.pagination.totalPages || 1);
          setTotalRecords(res.pagination.total || 0);
        }
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load invoices', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, billingMonthFilter, programFilter, sessionFilter, dateFrom, dateTo]);

  useEffect(() => {
    const loadMaster = async () => {
      const [stuRes, typesRes, progRes, sessRes, setRes] = await Promise.all([
        api.get('/student?limit=1500').catch(() => null),
        api.get('/fees/type').catch(() => null),
        api.get('/program').catch(() => null),
        api.get('/academic-session').catch(() => null),
        api.get('/setting').catch(() => null)
      ]);
      if (stuRes?.success && Array.isArray(stuRes.data)) setStudentsList(stuRes.data);
      if (typesRes?.success && Array.isArray(typesRes.data)) setFeeTypes(typesRes.data.filter(t => t.isActive !== false));
      if (progRes?.success && Array.isArray(progRes.data)) setProgramsList(progRes.data);
      if (sessRes?.success && Array.isArray(sessRes.data)) setSessionsList(sessRes.data);
      if (setRes?.success) setSchoolSetting(setRes.data);
    };
    loadMaster();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchInvoices();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchInvoices]);

  const handleOpenCreate = () => {
    setEditingInvoice(null);
    setStudentPreviousArrears(0);
    const defaultHead = feeTypes[0]
      ? { feeTypeId: feeTypes[0]._id, head: feeTypes[0].name, amount: Number(feeTypes[0].defaultAmount) || 8000, isRecurring: feeTypes[0].isRecurring !== false }
      : { feeTypeId: '', head: 'Monthly Tuition Fee', amount: 8000, isRecurring: true };
    const defaultDue = new Date();
    defaultDue.setDate(10);
    setFormData({
      studentId: '',
      student: '',
      admissionNo: '',
      className: '',
      programName: '',
      sessionName: '',
      section: 'A',
      billingMonth: CURRENT_YM,
      billingFrequency: 'Monthly',
      date: new Date().toISOString().split('T')[0],
      dueDate: defaultDue.toISOString().split('T')[0],
      feeItems: [defaultHead],
      approvedDiscount: 0,
      discountReason: '',
      applicableFine: 0,
      fineReason: '',
      paid: 0,
      paymentMethod: 'Cash',
      isDraft: false,
      note: ''
    });
    setIsBuilderOpen(true);
  };

  const handleOpenEditDraft = (inv) => {
    setEditingInvoice(inv);
    setStudentPreviousArrears(Number(inv.previousArrears) || 0);
    const items = Array.isArray(inv.feeItems) && inv.feeItems.length > 0
      ? inv.feeItems.map(i => ({
          feeTypeId: i.feeTypeId || '',
          head: i.head || 'Fee Item',
          amount: Number(i.amount) || 0,
          isRecurring: i.isRecurring !== false
        }))
      : [{ feeTypeId: '', head: inv.feeType || 'Tuition Fee', amount: Number(inv.subtotal || inv.amount) || 0, isRecurring: true }];

    const dVal = inv.issueDate || inv.date;
    const dueVal = inv.dueDate;
    setFormData({
      studentId: inv.studentId || '',
      student: inv.student || '',
      admissionNo: inv.admissionNo || '',
      className: inv.className || '',
      programName: inv.programName || inv.className || '',
      sessionName: inv.sessionName || '',
      section: inv.section || 'A',
      billingMonth: inv.billingMonth || CURRENT_YM,
      billingFrequency: inv.billingFrequency || 'Monthly',
      date: dVal ? new Date(dVal).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      dueDate: dueVal ? new Date(dueVal).toISOString().split('T')[0] : '',
      feeItems: items,
      approvedDiscount: Number(inv.approvedDiscount ?? inv.waiver) || 0,
      discountReason: inv.discountReason || '',
      applicableFine: Number(inv.applicableFine ?? inv.fine) || 0,
      fineReason: inv.fineReason || '',
      paid: Number(inv.paid) || 0,
      paymentMethod: inv.paymentMethod || 'Cash',
      isDraft: inv.status === 'Draft',
      note: inv.note || ''
    });
    setIsBuilderOpen(true);
  };

  const handleStudentSelect = async (e) => {
    const val = e.target.value;
    const found = studentsList.find(s => s._id === val || s.admissionNo === val);
    if (!found) {
      setFormData(prev => ({ ...prev, studentId: '', student: '' }));
      setStudentPreviousArrears(0);
      return;
    }

    const stuName = found.fullName || `${found.firstName || ''} ${found.lastName || ''}`.trim();
    setFormData(prev => ({
      ...prev,
      studentId: found._id,
      student: stuName,
      admissionNo: found.admissionNo || '',
      className: found.className || '',
      programName: found.programName || found.className || '',
      sessionName: found.sessionName || found.academicYear || '',
      section: found.section || 'A'
    }));

    // Load student's active assignment and arrears from live API
    try {
      const [asgRes, invRes] = await Promise.all([
        api.get('/fees/assignments', { params: { studentId: found._id, status: 'Active' } }).catch(() => null),
        api.get('/fees-invoice', { params: { studentId: found._id, limit: 50 } }).catch(() => null)
      ]);
      if (invRes?.success && Array.isArray(invRes.data)) {
        const openBal = invRes.data
          .filter(i => i.status !== 'Cancelled' && i.status !== 'Draft')
          .reduce((acc, i) => acc + (Number(i.balance) || 0), 0);
        setStudentPreviousArrears(openBal);
      }
      if (asgRes?.success && Array.isArray(asgRes.data) && asgRes.data.length > 0) {
        const activeAsg = asgRes.data[0];
        if (Array.isArray(activeAsg.feeItems) && activeAsg.feeItems.length > 0) {
          setFormData(prev => ({
            ...prev,
            feeItems: activeAsg.feeItems.map(i => ({
              feeTypeId: i.feeTypeId || '',
              head: i.head,
              amount: Number(i.amount) || 0,
              isRecurring: i.isRecurring !== false
            })),
            approvedDiscount: Number(activeAsg.approvedDiscount) || 0,
            discountReason: activeAsg.concessionReason || ''
          }));
        }
      }
    } catch (_) {}
  };

  const addLineItem = () => {
    setFormData(prev => ({
      ...prev,
      feeItems: [...prev.feeItems, { feeTypeId: '', head: '', amount: 0, isRecurring: true }]
    }));
  };

  const updateLineItem = (idx, patch) => {
    setFormData(prev => ({
      ...prev,
      feeItems: prev.feeItems.map((it, i) => (i === idx ? { ...it, ...patch } : it))
    }));
  };

  const removeLineItem = (idx) => {
    if (formData.feeItems.length <= 1) return;
    setFormData(prev => ({
      ...prev,
      feeItems: prev.feeItems.filter((_, i) => i !== idx)
    }));
  };

  const builderTotals = useMemo(() => {
    const subtotal = formData.feeItems.reduce((s, it) => s + (Number(it.amount) || 0), 0);
    const discount = Math.max(0, Number(formData.approvedDiscount) || 0);
    const fine = Math.max(0, Number(formData.applicableFine) || 0);
    const netPayable = Math.max(0, subtotal - discount + fine);
    const paidNow = formData.isDraft ? 0 : Math.min(netPayable, Math.max(0, Number(formData.paid) || 0));
    const balance = Math.max(0, netPayable - paidNow);
    return { subtotal, discount, fine, netPayable, paidNow, balance };
  }, [formData]);

  const handleSaveInvoice = async (e, saveAsDraftFlag = false) => {
    e.preventDefault();
    if (!formData.student.trim() && !formData.admissionNo.trim()) {
      showToast('Please select a student first.', 'error');
      return;
    }
    if (builderTotals.subtotal <= 0) {
      showToast('Invoice line items total must be greater than 0.', 'error');
      return;
    }

    const payload = {
      ...formData,
      isDraft: saveAsDraftFlag,
      issueNow: editingInvoice && editingInvoice.status === 'Draft' && !saveAsDraftFlag,
      feeItems: formData.feeItems.filter(it => it.head.trim() && Number(it.amount) > 0),
      subtotal: builderTotals.subtotal,
      amount: builderTotals.subtotal,
      approvedDiscount: builderTotals.discount,
      applicableFine: builderTotals.fine,
      paid: saveAsDraftFlag ? 0 : Number(formData.paid) || 0
    };

    try {
      let res;
      if (editingInvoice) {
        res = await api.put(`/fees-invoice/${editingInvoice._id}`, payload);
      } else {
        res = await api.post('/fees-invoice', payload);
      }
      if (res?.success) {
        showToast(res.message || 'Invoice saved.');
        setIsBuilderOpen(false);
        fetchInvoices();
      } else {
        showToast(res?.message || 'Failed to save invoice', 'error');
      }
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Save failed', 'error');
    }
  };

  const handleIssueDraft = async (inv) => {
    try {
      const res = await api.put(`/fees-invoice/${inv._id}`, { action: 'issue_draft' });
      if (res?.success) {
        showToast(res.message || 'Draft issued.');
        fetchInvoices();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to issue draft', 'error');
    }
  };

  const handleDeleteDraft = async (inv) => {
    if (!confirm(`Delete draft invoice ${inv.invoiceNo || inv._id}?`)) return;
    try {
      const res = await api.delete(`/fees-invoice/${inv._id}`);
      if (res?.success) {
        showToast('Draft deleted.');
        fetchInvoices();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Delete failed', 'error');
    }
  };

  const handleSubmitAdjustment = async (e) => {
    e.preventDefault();
    if (!adjustTarget) return;
    try {
      const res = await api.post('/fees/adjustments', {
        invoiceId: adjustTarget._id,
        itemType: adjustForm.itemType,
        discountType: adjustForm.discountType,
        amount: Number(adjustForm.amount),
        reason: adjustForm.reason
      });
      if (res?.success) {
        showToast(res.message || 'Adjustment applied.');
        setIsAdjustOpen(false);
        fetchInvoices();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Adjustment failed', 'error');
    }
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim()) {
      showToast('Cancellation reason is required.', 'error');
      return;
    }
    try {
      const res = await api.put(`/fees-invoice/${cancelTarget._id}`, {
        action: 'cancel',
        reason: cancelReason.trim()
      });
      if (res?.success) {
        showToast(res.message || 'Invoice cancelled.');
        setIsCancelOpen(false);
        fetchInvoices();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Cancel failed', 'error');
    }
  };

  const handlePreviewGenerate = useCallback(async () => {
    try {
      setGenLoading(true);
      const res = await api.get('/fees/generate', { params: genForm });
      if (res?.success) {
        setGenPreview(res.data || []);
        setGenSummary(res.summary || { eligible: 0, alreadyGenerated: 0, estimatedTotal: 0 });
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Preview failed', 'error');
    } finally {
      setGenLoading(false);
    }
  }, [genForm]);

  const handleExecuteGenerate = async () => {
    try {
      setGenLoading(true);
      const res = await api.post('/fees/generate', genForm);
      if (res?.success) {
        showToast(res.message || 'Invoices generated.');
        setIsGenerateOpen(false);
        fetchInvoices();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Bulk generation failed', 'error');
    } finally {
      setGenLoading(false);
    }
  };

  const handleViewReceipt = async (inv) => {
    try {
      const res = await api.get(`/fees-invoice/${inv._id}`);
      const receipts = res?.data?.receipts || [];
      if (receipts.length > 0) {
        setSelectedReceipt(receipts[0]);
      } else {
        setSelectedReceipt({
          receiptNo: inv.invoiceNo || inv.challanNo || 'COUNTER-RCPT',
          studentName: inv.student,
          fatherName: inv.fatherName,
          admissionNo: inv.admissionNo,
          programName: inv.programName || inv.className,
          sessionName: inv.sessionName || inv.academicYear,
          invoiceNo: inv.invoiceNo || inv.challanNo,
          feeDetails: inv.feeItems?.length ? inv.feeItems : [{ head: inv.feeType, amount: inv.subtotal || inv.amount }],
          receivedAmount: inv.paid,
          remainingInvoiceBalance: inv.balance,
          paymentMethod: inv.paymentMethod || 'Cash',
          paymentDate: inv.updatedAt || inv.date
        });
      }
      setIsReceiptOpen(true);
    } catch (_) {
      showToast('Failed to load receipt details', 'error');
    }
  };

  const exportColumns = [
    { key: 'invoiceNo', label: 'Invoice No' },
    { key: 'student', label: 'Student' },
    { key: 'admissionNo', label: 'Admission No' },
    { key: 'programName', label: 'Program / Class' },
    { key: 'billingMonth', label: 'Period' },
    { key: 'feeType', label: 'Particulars' },
    { key: 'subtotal', label: 'Subtotal' },
    { key: 'approvedDiscount', label: 'Discount' },
    { key: 'applicableFine', label: 'Fine' },
    { key: 'netPayable', label: 'Net Payable' },
    { key: 'paid', label: 'Paid' },
    { key: 'balance', label: 'Balance' },
    { key: 'status', label: 'Status' }
  ];

  const exportData = records.map(r => ({
    invoiceNo: r.invoiceNo || r.challanNo || '—',
    student: r.student || '—',
    admissionNo: r.admissionNo || '—',
    programName: r.programName || r.className || '—',
    billingMonth: r.billingMonth || '—',
    feeType: r.feeType || '—',
    subtotal: r.subtotal ?? r.amount ?? 0,
    approvedDiscount: r.approvedDiscount ?? r.waiver ?? 0,
    applicableFine: r.applicableFine ?? r.fine ?? 0,
    netPayable: r.netPayable ?? r.amount ?? 0,
    paid: r.paid || 0,
    balance: r.balance || 0,
    status: r.status || 'Unpaid'
  }));

  const uniqueClasses = useMemo(() => {
    const set = new Set(studentsList.map(s => s.className).filter(Boolean));
    programsList.forEach(p => { if (p.name) set.add(p.name); });
    return Array.from(set);
  }, [studentsList, programsList]);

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
            <FileText className="h-6 w-6 text-[#084A86]" />
            Fees Invoice &amp; Billing Manager
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Issue manual multi-head invoices, run automated Monthly / Semester / One-Time billing from Fee Assignments, apply approved concessions, and print official challans &amp; receipts.
          </p>
        </div>
        <div className="flex items-center text-xs text-zinc-400">
          <Link href="/dashboard" className="hover:text-zinc-600">Dashboard</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <Link href="/dashboard/fees" className="hover:text-zinc-600">Fees</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <span className="text-zinc-950 font-bold">Fees Invoice</span>
        </div>
      </div>

      {/* 4 Server-Verified KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-4 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-[11px] text-zinc-500 font-bold uppercase tracking-wider">Matching Invoices</div>
            <div className="text-2xl font-black text-zinc-950 mt-1">{totalRecords}</div>
          </div>
          <div className="h-10 w-10 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-[#084A86]">
            <FileText className="h-5 w-5" />
          </div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-[11px] text-zinc-500 font-bold uppercase tracking-wider">Net Billed (Active)</div>
            <div className="text-2xl font-black text-zinc-950 mt-1">Rs. {(summary.totalBilled || 0).toLocaleString()}</div>
          </div>
          <div className="h-10 w-10 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
            <DollarSign className="h-5 w-5" />
          </div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-[11px] text-zinc-500 font-bold uppercase tracking-wider">Confirmed Paid</div>
            <div className="text-2xl font-black text-emerald-700 mt-1">Rs. {(summary.totalPaid || 0).toLocaleString()}</div>
          </div>
          <div className="h-10 w-10 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-[11px] text-zinc-500 font-bold uppercase tracking-wider">Outstanding Balance</div>
            <div className="text-2xl font-black text-rose-700 mt-1">Rs. {(summary.totalBalance || 0).toLocaleString()}</div>
          </div>
          <div className="h-10 w-10 rounded-lg bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600">
            <Clock className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Filters & Primary Actions */}
      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search Invoice No (INV-...), Student, Admission No, Fee..."
              className="pl-9 h-9 text-xs border-zinc-200 rounded-xl"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TableExportToolbar data={exportData} columns={exportColumns} title="Fees Invoices Register" />
            <Button
              type="button"
              onClick={() => {
                setIsGenerateOpen(true);
                setGenPreview([]);
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 px-3.5 rounded-xl cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5 mr-1.5" /> Generate From Assignments
            </Button>
            <Button
              type="button"
              onClick={handleOpenCreate}
              style={{ backgroundColor: '#084A86' }}
              className="hover:opacity-95 text-white font-bold text-xs h-9 px-3.5 rounded-xl cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" /> Create Manual Invoice
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-zinc-100">
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white text-zinc-900 font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Unpaid">Unpaid</option>
              <option value="Partial">Partial</option>
              <option value="Paid">Paid</option>
              <option value="Overdue">Overdue</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Billing Month</label>
            <div className="flex gap-1">
              <input
                type="month"
                value={billingMonthFilter === 'ALL' ? '' : billingMonthFilter}
                onChange={(e) => { setBillingMonthFilter(e.target.value || 'ALL'); setPage(1); }}
                className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white text-zinc-900"
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Program / Class</label>
            <select
              value={programFilter}
              onChange={(e) => { setProgramFilter(e.target.value); setPage(1); }}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white text-zinc-900 font-medium"
            >
              <option value="ALL">All Programs</option>
              {uniqueClasses.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Session</label>
            <select
              value={sessionFilter}
              onChange={(e) => { setSessionFilter(e.target.value); setPage(1); }}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white text-zinc-900 font-medium"
            >
              <option value="ALL">All Sessions</option>
              {sessionsList.map(s => <option key={s._id} value={s.name}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Issue From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
              className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white text-zinc-900"
            />
          </div>
          <div className="flex items-end gap-1">
            <div className="flex-1">
              <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Issue To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
                className="w-full h-8 text-xs border border-zinc-200 rounded-lg px-2 bg-white text-zinc-900"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch(''); setStatusFilter('ALL'); setBillingMonthFilter('ALL');
                setProgramFilter('ALL'); setSessionFilter('ALL'); setDateFrom(''); setDateTo(''); setPage(1);
              }}
              className="h-8 px-2 text-xs cursor-pointer"
              title="Reset filters"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 uppercase text-[10px] font-bold">
              <tr>
                <th className="px-4 py-3">Invoice / Challan</th>
                <th className="px-4 py-3">Student &amp; Program</th>
                <th className="px-4 py-3">Fee Heads &amp; Period</th>
                <th className="px-4 py-3 text-right">Subtotal</th>
                <th className="px-4 py-3 text-right">Disc / Fine</th>
                <th className="px-4 py-3 text-right">Net / Paid</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3">Status &amp; Due</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr>
                  <td colSpan="9" className="px-4 py-12 text-center text-zinc-400">Loading invoices from ledger...</td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan="9" className="px-4 py-12 text-center text-zinc-400">No invoices match the current filter.</td>
                </tr>
              ) : records.map((inv) => {
                const badgeClass = STATUS_BADGE[inv.status] || STATUS_BADGE.Unpaid;
                return (
                  <tr key={inv._id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="px-4 py-3 align-top">
                      <div className="font-mono font-bold text-[#084A86]">{inv.invoiceNo || inv.challanNo || 'LEGACY'}</div>
                      {inv.challanNo && <div className="text-[10px] text-zinc-500 font-mono">Challan #{inv.challanNo}</div>}
                      <div className="text-[10px] text-zinc-400 mt-0.5">{formatDateDMY(inv.issueDate || inv.date || inv.createdAt)}</div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex items-center gap-2">
                        <StudentAvatar name={inv.student} size="xs" />
                        <div>
                          <div className="font-bold text-zinc-950">{inv.student || '—'}</div>
                          <div className="text-[10px] text-zinc-500">
                            {inv.admissionNo || 'No ADM'} • {inv.programName || inv.className || '—'}
                            {inv.sessionName ? ` (${inv.sessionName})` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-zinc-900">{inv.feeType || 'Tuition Fee'}</div>
                      <div className="text-[10px] text-zinc-500">
                        Period: {inv.billingMonth || '—'} • {inv.billingFrequency || inv.feeCriteria || 'Monthly'}
                      </div>
                      {Number(inv.previousArrears) > 0 && (
                        <div className="text-[10px] font-bold text-amber-700 mt-0.5">
                          Prior Arrears Note: Rs. {Number(inv.previousArrears).toLocaleString()}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-top font-mono font-semibold text-zinc-900">
                      Rs. {Number(inv.subtotal ?? inv.amount ?? 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right align-top font-mono">
                      <div className="text-emerald-700">-{Number(inv.approvedDiscount ?? inv.waiver ?? 0).toLocaleString()}</div>
                      {Number(inv.applicableFine ?? inv.fine ?? 0) > 0 && (
                        <div className="text-rose-600 text-[10px]">+{Number(inv.applicableFine ?? inv.fine).toLocaleString()} fine</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-top font-mono">
                      <div className="font-bold text-zinc-950">Rs. {Number(inv.netPayable ?? inv.amount ?? 0).toLocaleString()}</div>
                      <div className="text-emerald-700 text-[11px]">Paid: {Number(inv.paid || 0).toLocaleString()}</div>
                    </td>
                    <td className="px-4 py-3 text-right align-top font-mono font-black text-rose-700">
                      Rs. {Number(inv.balance || 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
                        {inv.status}
                      </span>
                      {inv.dueDate && (
                        <div className="text-[10px] text-zinc-500 mt-1">Due: {formatDateDMY(inv.dueDate)}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        {inv.status !== 'Cancelled' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { setSelectedSlip(inv); setIsChallanOpen(true); }}
                            className="h-7 px-2 text-[10px] font-bold cursor-pointer"
                            title="Print / Download 3-Copy Fee Challan"
                          >
                            <Printer className="h-3 w-3 mr-1" /> Challan
                          </Button>
                        )}
                        {Number(inv.paid) > 0 && inv.status !== 'Cancelled' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleViewReceipt(inv)}
                            className="h-7 px-2 text-[10px] font-bold text-emerald-700 border-emerald-200 hover:bg-emerald-50 cursor-pointer"
                            title="Official Payment Receipt"
                          >
                            <ReceiptText className="h-3 w-3 mr-1" /> Receipt
                          </Button>
                        )}
                        {inv.status === 'Draft' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenEditDraft(inv)}
                              className="h-7 px-2 text-[10px] font-bold cursor-pointer"
                            >
                              <Edit className="h-3 w-3 mr-1" /> Edit
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleIssueDraft(inv)}
                              className="h-7 px-2 text-[10px] font-bold bg-[#084A86] text-white cursor-pointer"
                            >
                              Issue
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleDeleteDraft(inv)}
                              className="h-7 px-2 text-[10px] text-rose-600 border-rose-200 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </>
                        )}
                        {inv.status !== 'Draft' && inv.status !== 'Cancelled' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setAdjustTarget(inv);
                                setAdjustForm({ itemType: 'Discount', discountType: 'Fixed', amount: '', reason: '' });
                                setIsAdjustOpen(true);
                              }}
                              className="h-7 px-2 text-[10px] font-bold text-indigo-700 border-indigo-200 cursor-pointer"
                              title="Apply Concession / Discount / Fine"
                            >
                              <Percent className="h-3 w-3" />
                            </Button>
                            {Number(inv.paid || 0) === 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setCancelTarget(inv);
                                  setCancelReason('');
                                  setIsCancelOpen(true);
                                }}
                                className="h-7 px-2 text-[10px] text-rose-700 border-rose-200 hover:bg-rose-50 cursor-pointer"
                                title="Cancel Unpaid Invoice"
                              >
                                <Ban className="h-3 w-3" />
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-200 bg-zinc-50 text-xs text-zinc-600">
          <div>
            Showing page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalRecords} total invoices)
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className="h-8 px-2.5 text-xs cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Prev
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              className="h-8 px-2.5 text-xs cursor-pointer"
            >
              Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODAL 1: MANUAL / MULTI-HEAD INVOICE BUILDER              */}
      {/* ========================================================= */}
      {isBuilderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 bg-[#084A86] text-white sticky top-0 z-10">
              <div>
                <h2 className="text-base font-bold">{editingInvoice ? `Edit Draft ${editingInvoice.invoiceNo}` : 'Create Multi-Head Student Fee Invoice'}</h2>
                <p className="text-[11px] text-blue-100">Auto-assigns INV-YYYY-000001 sequence and records Student Financial Ledger entries upon issuance.</p>
              </div>
              <button onClick={() => setIsBuilderOpen(false)} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => handleSaveInvoice(e, false)} className="p-6 space-y-5">
              {/* Student Picker */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Select Student *</label>
                  <select
                    value={formData.studentId}
                    onChange={handleStudentSelect}
                    disabled={Boolean(editingInvoice)}
                    className="w-full h-10 bg-white border border-zinc-200 rounded-xl px-3 text-xs text-zinc-950 font-medium"
                  >
                    <option value="">-- Choose Student --</option>
                    {studentsList.map(s => (
                      <option key={s._id} value={s._id}>
                        {s.fullName || `${s.firstName} ${s.lastName}`} ({s.admissionNo} — {s.className})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Program &amp; Session</label>
                  <Input
                    readOnly
                    value={[formData.programName || formData.className, formData.sessionName].filter(Boolean).join(' • ') || 'Auto-filled from student'}
                    className="h-10 bg-zinc-50 text-xs"
                  />
                </div>
              </div>

              {studentPreviousArrears > 0 && (
                <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between">
                  <span className="font-semibold">Previous Outstanding Arrears (Shown Separately on Slip):</span>
                  <strong className="font-mono text-sm">Rs. {studentPreviousArrears.toLocaleString()}</strong>
                </div>
              )}

              {/* Billing Dates */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Billing Month</label>
                  <Input
                    type="month"
                    value={formData.billingMonth}
                    onChange={e => setFormData({ ...formData, billingMonth: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Frequency</label>
                  <select
                    value={formData.billingFrequency}
                    onChange={e => setFormData({ ...formData, billingFrequency: e.target.value })}
                    className="w-full h-9 border border-zinc-200 rounded-lg px-2 text-xs bg-white"
                  >
                    <option value="Monthly">Monthly</option>
                    <option value="Semester Wise">Semester Wise</option>
                    <option value="Quarterly">Quarterly</option>
                    <option value="Annual">Annual</option>
                    <option value="One Time">One Time</option>
                    <option value="Custom">Custom</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Issue Date</label>
                  <Input
                    type="date"
                    value={formData.date}
                    onChange={e => setFormData({ ...formData, date: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Due Date</label>
                  <Input
                    type="date"
                    value={formData.dueDate}
                    onChange={e => setFormData({ ...formData, dueDate: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {/* Multi Line Items */}
              <div className="border border-zinc-200 rounded-xl p-4 space-y-3 bg-zinc-50/70">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase text-zinc-700">Invoice Fee Heads (Line Items)</h3>
                  <Button type="button" size="sm" variant="outline" onClick={addLineItem} className="h-7 text-[11px] font-bold cursor-pointer">
                    <Plus className="h-3 w-3 mr-1" /> Add Fee Head
                  </Button>
                </div>

                {formData.feeItems.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-4">
                      <select
                        value={it.feeTypeId}
                        onChange={(e) => {
                          const selectedType = feeTypes.find(ft => ft._id === e.target.value);
                          if (selectedType) {
                            updateLineItem(idx, {
                              feeTypeId: selectedType._id,
                              head: selectedType.name,
                              amount: Number(selectedType.defaultAmount) || it.amount,
                              isRecurring: selectedType.isRecurring !== false
                            });
                          } else {
                            updateLineItem(idx, { feeTypeId: '' });
                          }
                        }}
                        className="w-full h-9 border border-zinc-200 rounded-lg px-2 text-xs bg-white"
                      >
                        <option value="">Custom Head...</option>
                        {feeTypes.map(ft => <option key={ft._id} value={ft._id}>{ft.name} ({ft.billingFrequency})</option>)}
                      </select>
                    </div>
                    <div className="col-span-4">
                      <Input
                        value={it.head}
                        onChange={(e) => updateLineItem(idx, { head: e.target.value })}
                        placeholder="Fee Head Label"
                        className="h-9 text-xs bg-white"
                      />
                    </div>
                    <div className="col-span-3">
                      <Input
                        type="number"
                        min="0"
                        value={it.amount}
                        onChange={(e) => updateLineItem(idx, { amount: e.target.value })}
                        placeholder="Amount"
                        className="h-9 text-xs bg-white font-mono font-bold"
                      />
                    </div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => removeLineItem(idx)}
                        disabled={formData.feeItems.length <= 1}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-30 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Financial Breakdown & Optional Immediate Counter Collection */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-blue-50/50 border border-blue-100 rounded-xl p-4">
                <div>
                  <label className="text-[11px] font-bold text-zinc-700 block mb-1">Approved Discount (Rs.)</label>
                  <Input
                    type="number"
                    min="0"
                    value={formData.approvedDiscount}
                    onChange={e => setFormData({ ...formData, approvedDiscount: e.target.value })}
                    className="h-9 text-xs bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-zinc-700 block mb-1">Applicable Fine (Rs.)</label>
                  <Input
                    type="number"
                    min="0"
                    value={formData.applicableFine}
                    onChange={e => setFormData({ ...formData, applicableFine: e.target.value })}
                    className="h-9 text-xs bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-emerald-700 block mb-1">Collect Immediately (Optional)</label>
                  <Input
                    type="number"
                    min="0"
                    max={builderTotals.netPayable}
                    value={formData.paid}
                    onChange={e => setFormData({ ...formData, paid: e.target.value })}
                    className="h-9 text-xs bg-white font-mono font-bold text-emerald-700"
                  />
                </div>

                <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-blue-200 text-xs">
                  <span>Subtotal: <strong className="font-mono">Rs. {builderTotals.subtotal.toLocaleString()}</strong></span>
                  <span>Net Payable: <strong className="font-mono text-[#084A86]">Rs. {builderTotals.netPayable.toLocaleString()}</strong></span>
                  <span>Balance After Save: <strong className="font-mono text-rose-700">Rs. {builderTotals.balance.toLocaleString()}</strong></span>
                </div>
              </div>

              {Number(formData.paid) > 0 && (
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Immediate Payment Method</label>
                  <select
                    value={formData.paymentMethod}
                    onChange={e => setFormData({ ...formData, paymentMethod: e.target.value })}
                    className="w-full h-9 border border-zinc-200 rounded-xl px-3 text-xs bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Deposit">Bank Deposit</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Remarks / Notes</label>
                <Input
                  value={formData.note}
                  onChange={e => setFormData({ ...formData, note: e.target.value })}
                  placeholder="Optional invoice remarks..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-zinc-200">
                <Button type="button" variant="ghost" onClick={() => setIsBuilderOpen(false)} className="text-xs cursor-pointer">
                  Cancel
                </Button>
                {!editingInvoice || editingInvoice.status === 'Draft' ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={(e) => handleSaveInvoice(e, true)}
                    className="text-xs font-bold border-zinc-300 cursor-pointer"
                  >
                    Save as Draft
                  </Button>
                ) : null}
                <Button
                  type="submit"
                  style={{ backgroundColor: '#084A86' }}
                  className="text-white text-xs font-bold px-5 h-9 rounded-xl cursor-pointer"
                >
                  {editingInvoice ? 'Issue Draft Invoice' : 'Issue Official Invoice'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 2: GENERATE INVOICES FROM ASSIGNMENTS (BULK/SINGLE) */}
      {/* ========================================================= */}
      {isGenerateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 bg-emerald-700 text-white sticky top-0 z-10">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Sparkles className="h-4 w-4" />
                  Generate Invoices from Student Fee Assignments
                </h2>
                <p className="text-[11px] text-emerald-100">
                  Idempotent period billing: prevents duplicate invoices for the same period &amp; ensures One-Time charges never repeat monthly.
                </p>
              </div>
              <button onClick={() => setIsGenerateOpen(false)} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Billing Mode</label>
                  <select
                    value={genForm.generationMode}
                    onChange={e => setGenForm({ ...genForm, generationMode: e.target.value })}
                    className="w-full h-9 border border-zinc-200 rounded-lg px-2 text-xs bg-white font-semibold"
                  >
                    <option value="Monthly">Monthly Billing</option>
                    <option value="Semester">Semester Billing</option>
                    <option value="One Time">One-Time Fees Only</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Billing Month</label>
                  <Input
                    type="month"
                    value={genForm.billingMonth}
                    onChange={e => setGenForm({ ...genForm, billingMonth: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Issue Date</label>
                  <Input
                    type="date"
                    value={genForm.issueDate}
                    onChange={e => setGenForm({ ...genForm, issueDate: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Due Date (Optional)</label>
                  <Input
                    type="date"
                    value={genForm.dueDate}
                    onChange={e => setGenForm({ ...genForm, dueDate: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Program</label>
                  <select
                    value={genForm.programName}
                    onChange={e => setGenForm({ ...genForm, programName: e.target.value })}
                    className="w-full h-9 border border-zinc-200 rounded-lg px-2 text-xs bg-white"
                  >
                    <option value="ALL">All Programs</option>
                    {uniqueClasses.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Session</label>
                  <select
                    value={genForm.sessionName}
                    onChange={e => setGenForm({ ...genForm, sessionName: e.target.value })}
                    className="w-full h-9 border border-zinc-200 rounded-lg px-2 text-xs bg-white"
                  >
                    <option value="ALL">All Sessions</option>
                    {sessionsList.map(s => <option key={s._id} value={s.name}>{s.name}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-zinc-700 block mb-1">Specific Student (Optional — blank for Bulk)</label>
                  <select
                    value={genForm.studentId}
                    onChange={e => setGenForm({ ...genForm, studentId: e.target.value })}
                    className="w-full h-9 border border-zinc-200 rounded-lg px-2 text-xs bg-white"
                  >
                    <option value="">All Students Matching Filters (Bulk)</option>
                    {studentsList.map(s => (
                      <option key={s._id} value={s._id}>
                        {s.fullName || `${s.firstName} ${s.lastName}`} ({s.admissionNo})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                <label className="flex items-center gap-2 text-xs text-zinc-700 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={genForm.includeOneTime}
                    onChange={e => setGenForm({ ...genForm, includeOneTime: e.target.checked })}
                  />
                  Include unbilled One-Time charges (Admission/Security) alongside Monthly/Semester
                </label>
                <Button
                  type="button"
                  onClick={handlePreviewGenerate}
                  disabled={genLoading}
                  variant="outline"
                  className="text-xs font-bold h-8 cursor-pointer"
                >
                  {genLoading ? 'Checking...' : 'Preview Eligible Students'}
                </Button>
              </div>

              {genPreview.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-4 text-xs bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
                    <span>Eligible to Issue: <strong className="text-emerald-800">{genSummary.eligible}</strong></span>
                    <span>Already Generated (Safe Skip): <strong className="text-zinc-700">{genSummary.alreadyGenerated}</strong></span>
                    <span>Estimated Total Billing: <strong className="font-mono text-emerald-900">Rs. {(genSummary.estimatedTotal || 0).toLocaleString()}</strong></span>
                  </div>
                  <div className="max-h-56 overflow-y-auto border border-zinc-200 rounded-xl">
                    <table className="w-full text-xs">
                      <thead className="bg-zinc-100 text-[10px] uppercase font-bold text-zinc-600 sticky top-0">
                        <tr>
                          <th className="px-3 py-2 text-left">Student</th>
                          <th className="px-3 py-2 text-left">Program / Plan</th>
                          <th className="px-3 py-2 text-right">Net Payable</th>
                          <th className="px-3 py-2 text-left">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {genPreview.map(row => (
                          <tr key={row.assignmentId}>
                            <td className="px-3 py-2 font-semibold">{row.studentName} ({row.admissionNo})</td>
                            <td className="px-3 py-2 text-zinc-600">{row.programName} — {row.feeStructureName}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold">Rs. {Number(row.estimatedNetPayable).toLocaleString()}</td>
                            <td className="px-3 py-2">
                              {row.alreadyGenerated ? (
                                <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-100 text-zinc-600 font-semibold">
                                  Skip ({row.existingInvoiceNo})
                                </span>
                              ) : (
                                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                                  Will Issue
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200">
                <Button type="button" variant="ghost" onClick={() => setIsGenerateOpen(false)} className="text-xs cursor-pointer">Close</Button>
                <Button
                  type="button"
                  onClick={handleExecuteGenerate}
                  disabled={genLoading}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-5 h-9 rounded-xl cursor-pointer"
                >
                  {genLoading ? 'Generating...' : 'Run Invoice Generation'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 3: CONCESSION / DISCOUNT / FINE ADJUSTMENT          */}
      {/* ========================================================= */}
      {isAdjustOpen && adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#084A86] text-white">
              <h3 className="text-sm font-bold">Adjust Invoice {adjustTarget.invoiceNo}</h3>
              <button onClick={() => setIsAdjustOpen(false)} className="p-1 rounded hover:bg-white/15 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitAdjustment} className="p-5 space-y-4 text-xs">
              <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                <div className="font-bold text-zinc-900">{adjustTarget.student} ({adjustTarget.admissionNo})</div>
                <div className="text-zinc-600 mt-0.5">
                  Subtotal: Rs. {Number(adjustTarget.subtotal || adjustTarget.amount).toLocaleString()} • Current Balance: <strong className="text-rose-700">Rs. {Number(adjustTarget.balance).toLocaleString()}</strong>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Adjustment Type</label>
                  <select
                    value={adjustForm.itemType}
                    onChange={e => setAdjustForm({ ...adjustForm, itemType: e.target.value })}
                    className="w-full h-9 border border-zinc-200 rounded-lg px-2 bg-white"
                  >
                    <option value="Discount">Discount</option>
                    <option value="Scholarship">Scholarship</option>
                    <option value="Fine">Add Late Fine</option>
                    <option value="FineWaiver">Waive Fine</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Mode</label>
                  <select
                    value={adjustForm.discountType}
                    disabled={adjustForm.itemType === 'Fine' || adjustForm.itemType === 'FineWaiver'}
                    onChange={e => setAdjustForm({ ...adjustForm, discountType: e.target.value })}
                    className="w-full h-9 border border-zinc-200 rounded-lg px-2 bg-white"
                  >
                    <option value="Fixed">Fixed (Rs.)</option>
                    <option value="Percentage">Percentage (%)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Amount *</label>
                <Input
                  type="number"
                  min="1"
                  required
                  value={adjustForm.amount}
                  onChange={e => setAdjustForm({ ...adjustForm, amount: e.target.value })}
                  placeholder="Enter amount or %"
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Approval Reason (Audit Log) *</label>
                <Input
                  required
                  value={adjustForm.reason}
                  onChange={e => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                  placeholder="e.g. Principal merit concession / Late fee waiver"
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200">
                <Button type="button" variant="ghost" onClick={() => setIsAdjustOpen(false)} className="text-xs cursor-pointer">Cancel</Button>
                <Button type="submit" style={{ backgroundColor: '#084A86' }} className="text-white text-xs font-bold cursor-pointer">Apply Adjustment</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 4: CANCEL INVOICE (AUDIT PROTECTED)                 */}
      {/* ========================================================= */}
      {isCancelOpen && cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 bg-rose-700 text-white">
              <h3 className="text-sm font-bold">Cancel Invoice {cancelTarget.invoiceNo}</h3>
              <button onClick={() => setIsCancelOpen(false)} className="p-1 rounded hover:bg-white/15 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmCancel} className="p-5 space-y-4 text-xs">
              <p className="text-zinc-600">
                Cancelling marks this invoice as <strong>Cancelled</strong>, reverses its debit in the Student Financial Ledger, and preserves the immutable audit trail.
              </p>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Cancellation Reason *</label>
                <Input
                  required
                  value={cancelReason}
                  onChange={e => setCancelReason(e.target.value)}
                  placeholder="Reason for cancellation..."
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200">
                <Button type="button" variant="ghost" onClick={() => setIsCancelOpen(false)} className="text-xs cursor-pointer">Back</Button>
                <Button type="submit" className="bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer">Confirm Cancel Invoice</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3-Copy Official Fee Challan Slip (Demand Notice) */}
      <ThreeCopyFeeSlipModal
        isOpen={isChallanOpen}
        onClose={() => setIsChallanOpen(false)}
        slipData={selectedSlip}
        schoolSetting={schoolSetting}
      />

      {/* Official Confirmed Payment Receipt (Confirmed Payments Only) */}
      <OfficialReceiptModal
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
        receiptData={selectedReceipt}
        schoolSetting={schoolSetting}
      />
    </div>
  );
}
