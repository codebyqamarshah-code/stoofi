'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Users,
  Plus,
  Search,
  Edit2,
  Clock,
  CheckCircle2,
  AlertCircle,
  X,
  Layers,
  History
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import api from '@/services/api';

const CONCESSION_TYPES = ['None', 'Fixed', 'Percentage', 'Scholarship', 'Sibling'];

export default function StudentFeeAssignmentsPage() {
  const [assignments, setAssignments] = useState([]);
  const [students, setStudents] = useState([]);
  const [structures, setStructures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  const [search, setSearch] = useState('');
  const [filterProgram, setFilterProgram] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('Active');

  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [assignMode, setAssignMode] = useState('single'); // 'single' | 'bulk'
  const [selectedBulkStudents, setSelectedBulkStudents] = useState([]);
  const [editingItem, setEditingItem] = useState(null);
  const [historyItem, setHistoryItem] = useState(null);

  const [form, setForm] = useState({
    studentId: '',
    feeStructureId: '',
    semesterLabel: '',
    effectiveStartDate: new Date().toISOString().slice(0, 10),
    concessionType: 'None',
    concessionValue: 0,
    specialFeeOverride: '',
    concessionReason: '',
    replaceExisting: false,
    changeReason: ''
  });

  const showToast = useCallback((type, msg) => {
    setToast({ type, msg });
    setTimeout(() => setToast(prev => (prev?.msg === msg ? null : prev)), 4500);
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [aRes, sRes, fsRes] = await Promise.all([
        api.get('/fees/assignments'),
        api.get('/student?limit=1000'),
        api.get('/fees/structure?status=ACTIVE')
      ]);
      if (aRes?.success) setAssignments(aRes.data || []);
      if (sRes?.success) setStudents(sRes.data || []);
      if (fsRes?.success) setStructures(fsRes.data || []);
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Failed to load fee assignments');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeStructure = useMemo(
    () => structures.find(s => String(s._id) === String(form.feeStructureId)) || null,
    [structures, form.feeStructureId]
  );

  const previewNumbers = useMemo(() => {
    const base = form.specialFeeOverride !== '' && Number(form.specialFeeOverride) >= 0
      ? Number(form.specialFeeOverride)
      : Number(activeStructure?.totalAmount || editingItem?.baseTotal || 0);
    const val = Math.max(0, Number(form.concessionValue) || 0);
    let disc = 0;
    if (form.concessionType === 'Percentage') disc = Math.round((base * Math.min(100, val)) / 100);
    else if (['Fixed', 'Scholarship', 'Sibling'].includes(form.concessionType)) disc = Math.min(base, val);
    return { base, disc, net: Math.max(0, base - disc) };
  }, [activeStructure, editingItem, form.concessionType, form.concessionValue, form.specialFeeOverride]);

  const openAssignModal = (mode = 'single') => {
    setEditingItem(null);
    setAssignMode(mode);
    setSelectedBulkStudents([]);
    setForm({
      studentId: students[0]?._id || '',
      feeStructureId: structures[0]?._id || '',
      semesterLabel: '',
      effectiveStartDate: new Date().toISOString().slice(0, 10),
      concessionType: 'None',
      concessionValue: 0,
      specialFeeOverride: '',
      concessionReason: '',
      replaceExisting: false,
      changeReason: ''
    });
    setIsAssignOpen(true);
  };

  const openEditAssignment = (item) => {
    setEditingItem(item);
    setAssignMode('single');
    setForm({
      studentId: item.studentId,
      feeStructureId: item.feeStructureId?._id || item.feeStructureId || '',
      semesterLabel: item.semesterLabel || '',
      effectiveStartDate: item.effectiveStartDate ? String(item.effectiveStartDate).slice(0, 10) : new Date().toISOString().slice(0, 10),
      concessionType: item.concessionType || 'None',
      concessionValue: item.concessionValue || 0,
      specialFeeOverride: item.specialFeeOverride !== null && item.specialFeeOverride !== undefined ? String(item.specialFeeOverride) : '',
      concessionReason: item.concessionReason || '',
      replaceExisting: false,
      changeReason: ''
    });
    setIsAssignOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      let res;
      if (editingItem) {
        res = await api.put(`/fees/assignments/${editingItem._id}`, form);
      } else {
        const payload = {
          ...form,
          studentIds: assignMode === 'bulk' ? selectedBulkStudents : [form.studentId]
        };
        res = await api.post('/fees/assignments', payload);
      }
      if (res?.success) {
        showToast('success', res.message || 'Assignment saved!');
        setIsAssignOpen(false);
        loadData();
      }
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Failed to save fee assignment');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (item) => {
    const nextStatus = item.status === 'Active' ? 'Paused' : 'Active';
    try {
      const res = await api.put(`/fees/assignments/${item._id}`, {
        status: nextStatus,
        changeReason: `Status changed to ${nextStatus}`
      });
      if (res?.success) {
        showToast('success', `Assignment is now ${nextStatus}.`);
        loadData();
      }
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Could not update status');
    }
  };

  const assignedStudentIds = useMemo(
    () => new Set(assignments.filter(a => a.status === 'Active').map(a => String(a.studentId))),
    [assignments]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter(a => {
      const matchQ = !q || `${a.studentName} ${a.admissionNo} ${a.programName} ${a.feeStructureName}`.toLowerCase().includes(q);
      const matchP = filterProgram === 'ALL' || a.programName === filterProgram;
      const matchS = filterStatus === 'ALL' || a.status === filterStatus;
      return matchQ && matchP && matchS;
    });
  }, [assignments, search, filterProgram, filterStatus]);

  return (
    <div className="space-y-6 pb-12">
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-xs font-bold text-white ${toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'}`}>
          {toast.type === 'error' ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 flex items-center gap-2">
            <Users className="h-6 w-6 text-[#084A86]" />
            Student Fee Assignments & Concessions
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Connect students and program enrollments to official Fee Structures with approved scholarships, overrides, and audit history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/fees/structure">
            <Button variant="outline" className="h-9 text-xs font-bold rounded-xl">
              <Layers className="h-3.5 w-3.5 mr-1.5" /> Manage Structures
            </Button>
          </Link>
          <Button variant="outline" onClick={() => openAssignModal('bulk')} className="h-9 text-xs font-bold rounded-xl border-[#084A86]/30 text-[#084A86]">
            Bulk Assign Students
          </Button>
          <Button onClick={() => openAssignModal('single')} className="h-9 bg-[#084A86] hover:bg-[#063968] text-white text-xs font-bold rounded-xl">
            <Plus className="h-4 w-4 mr-1" /> Assign Student Plan
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-zinc-500">Active Assignments</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">{assignments.filter(a => a.status === 'Active').length}</p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-zinc-500">Students Without Plan</p>
          <p className="text-2xl font-black text-amber-600 mt-1">{Math.max(0, students.length - assignedStudentIds.size)}</p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-zinc-500">Approved Discounts</p>
          <p className="text-2xl font-black text-[#084A86] mt-1">
            Rs. {assignments.filter(a => a.status === 'Active').reduce((s, a) => s + (Number(a.approvedDiscount) || 0), 0).toLocaleString()}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-zinc-500">Monthly / Cycle Value</p>
          <p className="text-2xl font-black text-zinc-950 mt-1">
            Rs. {assignments.filter(a => a.status === 'Active').reduce((s, a) => s + (Number(a.netPayablePerCycle) || 0), 0).toLocaleString()}
          </p>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-zinc-100 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search student name, admission no, program, plan..." className="pl-9 h-9 text-xs rounded-xl" />
          </div>
          <select value={filterProgram} onChange={e => setFilterProgram(e.target.value)} className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-semibold">
            <option value="ALL">All Programs</option>
            {Array.from(new Set(assignments.map(a => a.programName).filter(Boolean))).map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-semibold">
            <option value="ALL">All Status</option>
            <option value="Active">Active</option>
            <option value="Paused">Paused</option>
            <option value="Replaced">Replaced</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-[11px] uppercase font-bold text-zinc-600 bg-zinc-50 border-b border-zinc-200">
              <tr>
                <th className="px-4 py-3">Student & Admission No</th>
                <th className="px-4 py-3">Program & Session</th>
                <th className="px-4 py-3">Assigned Structure</th>
                <th className="px-4 py-3 text-right">Base Fee</th>
                <th className="px-4 py-3 text-right">Concession</th>
                <th className="px-4 py-3 text-right">Net Cycle Fee</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-zinc-500">Loading fee assignments...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-zinc-500">No fee assignments found. Assign a Fee Structure to start automated period billing.</td></tr>
              ) : (
                filtered.map(a => (
                  <tr key={a._id} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-zinc-950">{a.studentName}</div>
                      <span className="font-mono text-[11px] text-zinc-500">{a.admissionNo}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-zinc-800">{a.programName}</div>
                      <span className="text-[11px] text-zinc-500">{a.sessionName || a.academicYear} {a.semesterLabel ? `• ${a.semesterLabel}` : ''}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#084A86]">{a.feeStructureName}</div>
                      <span className="text-[10px] text-zinc-500">{a.billingFrequency}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono">Rs. {Number(a.baseTotal || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700">
                      {Number(a.approvedDiscount || 0) > 0 ? `- Rs. ${Number(a.approvedDiscount).toLocaleString()}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-zinc-950">
                      Rs. {Number(a.netPayablePerCycle || 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button type="button" onClick={() => handleToggleStatus(a)} className="cursor-pointer">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          a.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : a.status === 'Paused' ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-zinc-100 text-zinc-600'
                        }`}>{a.status}</span>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                      <Button size="sm" variant="ghost" onClick={() => setHistoryItem(a)} className="h-8 px-2 text-zinc-600" title="Assignment History">
                        <History className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => openEditAssignment(a)} className="h-8 px-2 text-[#084A86]">
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Assign / Edit Modal */}
      {isAssignOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full border border-zinc-200 shadow-2xl overflow-hidden my-8">
            <div className="p-4 border-b border-zinc-100 flex items-center justify-between bg-zinc-50">
              <h2 className="text-sm font-bold text-zinc-950 uppercase">
                {editingItem ? `Update Future Assignment — ${editingItem.studentName}` : assignMode === 'bulk' ? 'Bulk Assign Fee Structure' : 'Assign Student Fee Structure'}
              </h2>
              <button onClick={() => setIsAssignOpen(false)} className="text-zinc-400 hover:text-zinc-700"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3.5 text-xs max-h-[82vh] overflow-y-auto">
              {!editingItem && assignMode === 'single' && (
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Select Student *</Label>
                  <select value={form.studentId} onChange={e => setForm({ ...form, studentId: e.target.value })} className="flex h-9 w-full rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold" required>
                    {students.map(s => (
                      <option key={s._id} value={s._id}>
                        {s.firstName} {s.lastName} ({s.admissionNo}) — {s.className}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!editingItem && assignMode === 'bulk' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Select Students ({selectedBulkStudents.length} selected) *</Label>
                    <button
                      type="button"
                      onClick={() => setSelectedBulkStudents(
                        selectedBulkStudents.length === students.length ? [] : students.map(s => s._id)
                      )}
                      className="text-[11px] font-bold text-[#084A86] hover:underline"
                    >
                      {selectedBulkStudents.length === students.length ? 'Clear All' : 'Select All'}
                    </button>
                  </div>
                  <div className="max-h-40 overflow-y-auto border border-zinc-200 rounded-xl p-2 space-y-1 bg-zinc-50">
                    {students.map(s => (
                      <label key={s._id} className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-white cursor-pointer">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selectedBulkStudents.includes(s._id)}
                            onChange={() => setSelectedBulkStudents(prev =>
                              prev.includes(s._id) ? prev.filter(x => x !== s._id) : [...prev, s._id]
                            )}
                          />
                          <span className="font-semibold">{s.firstName} {s.lastName}</span>
                          <span className="font-mono text-zinc-500">({s.admissionNo})</span>
                        </span>
                        <span className="text-[10px] text-zinc-500">{s.className}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs font-bold">Fee Structure / Plan *</Label>
                <select value={form.feeStructureId} onChange={e => setForm({ ...form, feeStructureId: e.target.value })} className="flex h-9 w-full rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold" required>
                  {structures.map(st => (
                    <option key={st._id} value={st._id}>
                      {st.name} — Rs. {Number(st.totalAmount || 0).toLocaleString()} ({st.billingFrequency})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Effective Start Date</Label>
                  <Input type="date" value={form.effectiveStartDate} onChange={e => setForm({ ...form, effectiveStartDate: e.target.value })} className="h-9 text-xs rounded-xl" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Semester / Stage Label</Label>
                  <Input value={form.semesterLabel} onChange={e => setForm({ ...form, semesterLabel: e.target.value })} placeholder="e.g. Semester 1" className="h-9 text-xs rounded-xl" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Concession Type</Label>
                  <select value={form.concessionType} onChange={e => setForm({ ...form, concessionType: e.target.value })} className="flex h-9 w-full rounded-xl border border-zinc-300 px-2 text-xs font-semibold">
                    {CONCESSION_TYPES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">{form.concessionType === 'Percentage' ? 'Discount (%)' : 'Discount (Rs.)'}</Label>
                  <Input type="number" min="0" value={form.concessionValue} onChange={e => setForm({ ...form, concessionValue: Number(e.target.value) || 0 })} className="h-9 text-xs font-mono rounded-xl" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Special Override (Rs.)</Label>
                  <Input type="number" min="0" value={form.specialFeeOverride} onChange={e => setForm({ ...form, specialFeeOverride: e.target.value })} placeholder="Optional" className="h-9 text-xs font-mono rounded-xl" />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold">Adjustment / Approval Reason</Label>
                <Input value={form.concessionReason} onChange={e => setForm({ ...form, concessionReason: e.target.value })} placeholder="e.g. Merit Scholarship / Sibling Concession" className="h-9 text-xs rounded-xl" />
              </div>

              {!editingItem && (
                <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 cursor-pointer">
                  <input type="checkbox" checked={form.replaceExisting} onChange={e => setForm({ ...form, replaceExisting: e.target.checked })} />
                  Replace existing active assignment for same enrollment (historical invoices remain untouched)
                </label>
              )}

              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center justify-between text-xs font-bold">
                <span>Base: Rs. {previewNumbers.base.toLocaleString()} &bull; Discount: Rs. {previewNumbers.disc.toLocaleString()}</span>
                <span className="text-sm text-[#084A86]">Net Cycle Payable: Rs. {previewNumbers.net.toLocaleString()}</span>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                <Button type="button" variant="outline" onClick={() => setIsAssignOpen(false)} className="h-9 text-xs rounded-xl">Cancel</Button>
                <Button type="submit" disabled={saving} className="h-9 bg-[#084A86] hover:bg-[#063968] text-white text-xs font-bold rounded-xl px-5">
                  {saving ? 'Saving...' : editingItem ? 'Update Future Plan' : 'Assign Plan'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyItem && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-zinc-200 shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="font-bold text-sm text-zinc-950">Assignment Change History — {historyItem.studentName}</h3>
                <p className="text-xs text-zinc-500">{historyItem.admissionNo}</p>
              </div>
              <button onClick={() => setHistoryItem(null)} className="text-zinc-400 hover:text-zinc-700"><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100 text-xs">
              {(historyItem.history || []).map((h, i) => (
                <div key={i} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between font-bold text-zinc-900">
                    <span>{h.action}: {h.newStructureName}</span>
                    <span className="font-mono text-[#084A86]">Rs. {Number(h.newNetAmount || 0).toLocaleString()}</span>
                  </div>
                  <p className="text-zinc-500">{h.reason} &bull; By {h.performedByName || 'System'}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
