'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Plus,
  Search,
  Edit2,
  Trash2,
  X,
  Layers,
  CheckCircle2,
  AlertCircle,
  ToggleRight,
  ToggleLeft,
  Calendar,
  Users,
  Sparkles
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import api from '@/services/api';

const BILLING_FREQUENCIES = ['Monthly', 'Semester Wise', 'Annual', 'Quarterly', 'One Time', 'Custom'];

export default function FeeStructuresPage() {
  const [structures, setStructures] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [groups, setGroups] = useState([]);
  const [feeTypes, setFeeTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  const [search, setSearch] = useState('');
  const [filterProgram, setFilterProgram] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    programId: '',
    programName: '',
    offeringId: '',
    sessionId: '',
    sessionName: '',
    academicYear: String(new Date().getFullYear()),
    semesterOrYear: '',
    feeGroupId: '',
    billingFrequency: 'Monthly',
    billingStartDate: '',
    billingEndDate: '',
    dueDayOfMonth: '10',
    description: '',
    isActive: true,
    lateFineConfig: { enabled: false, type: 'Fixed', amount: 500, maxFine: 2000, graceDays: 5 },
    items: [{ feeTypeId: '', head: 'Monthly Tuition Fee', amount: 8000, billingFrequency: 'Monthly', isRecurring: true }]
  });

  const showToast = useCallback((type, msg) => {
    setToast({ type, msg });
    setTimeout(() => setToast(prev => (prev?.msg === msg ? null : prev)), 4500);
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [fsRes, progRes, offRes, sessRes, grpRes, ftRes] = await Promise.all([
        api.get('/fees/structure'),
        api.get('/academic-program/program').catch(() => null),
        api.get('/academic-program/offering').catch(() => null),
        api.get('/academic-program/session').catch(() => null),
        api.get('/fees/group?limit=100').catch(() => null),
        api.get('/fees/type?limit=200').catch(() => null)
      ]);
      if (fsRes?.success) setStructures(fsRes.data || []);
      if (progRes?.success) setPrograms(progRes.data || []);
      if (offRes?.success) setOfferings(offRes.data || []);
      if (sessRes?.success) setSessions(sessRes.data || []);
      if (grpRes?.success) setGroups(grpRes.data || []);
      if (ftRes?.success) setFeeTypes((ftRes.data || []).filter(t => t.isActive !== false));
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Failed to load fee structures');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingItem(null);
    const firstProg = programs[0];
    const firstSess = sessions.find(s => s.isCurrent) || sessions[0];
    setForm({
      name: firstProg ? `${firstProg.name} (${firstSess?.name || new Date().getFullYear()}) Fee Plan` : '',
      code: '',
      programId: firstProg?._id || '',
      programName: firstProg?.name || '',
      offeringId: '',
      sessionId: firstSess?._id || '',
      sessionName: firstSess?.name || '',
      academicYear: String(firstSess?.year || new Date().getFullYear()),
      semesterOrYear: firstProg?.defaultDuration || '2 Years',
      feeGroupId: groups[0]?._id || '',
      billingFrequency: 'Monthly',
      billingStartDate: firstSess?.startDate ? String(firstSess.startDate).slice(0, 10) : '',
      billingEndDate: firstSess?.endDate ? String(firstSess.endDate).slice(0, 10) : '',
      dueDayOfMonth: '10',
      description: '',
      isActive: true,
      lateFineConfig: { enabled: false, type: 'Fixed', amount: 500, maxFine: 2000, graceDays: 5 },
      items: [{ feeTypeId: '', head: 'Monthly Tuition Fee', amount: 8000, billingFrequency: 'Monthly', isRecurring: true }]
    });
    setIsModalOpen(true);
  };

  const openEditModal = (st) => {
    setEditingItem(st);
    setForm({
      name: st.name || '',
      code: st.code || '',
      programId: st.programId?._id || st.programId || '',
      programName: st.programName || '',
      offeringId: st.offeringId || '',
      sessionId: st.sessionId?._id || st.sessionId || '',
      sessionName: st.sessionName || '',
      academicYear: st.academicYear || String(new Date().getFullYear()),
      semesterOrYear: st.semesterOrYear || '',
      feeGroupId: st.feeGroupId?._id || st.feeGroupId || '',
      billingFrequency: st.billingFrequency || 'Monthly',
      billingStartDate: st.billingStartDate ? String(st.billingStartDate).slice(0, 10) : '',
      billingEndDate: st.billingEndDate ? String(st.billingEndDate).slice(0, 10) : '',
      dueDayOfMonth: String(st.dueDayOfMonth || 10),
      description: st.description || '',
      isActive: st.isActive !== false,
      lateFineConfig: st.lateFineConfig || { enabled: false, type: 'Fixed', amount: 0, maxFine: 0, graceDays: 5 },
      items: Array.isArray(st.items) && st.items.length > 0
        ? st.items.map(i => ({ ...i }))
        : [{ feeTypeId: '', head: 'Tuition Fee', amount: 8000, billingFrequency: 'Monthly', isRecurring: true }]
    });
    setIsModalOpen(true);
  };

  const handleOfferingPick = (offId) => {
    const off = offerings.find(o => String(o._id) === String(offId));
    if (!off) {
      setForm(prev => ({ ...prev, offeringId: offId }));
      return;
    }
    const fp = off.feePlan || {};
    const newItems = [
      { head: 'Admission Fee', amount: Number(fp.admissionFee) || 0, billingFrequency: 'One Time', isRecurring: false },
      { head: 'Tuition Fee', amount: Number(fp.tuitionFeePerTerm) || 25000, billingFrequency: form.billingFrequency || 'Semester Wise', isRecurring: true },
      { head: 'Laboratory / Practical Fee', amount: Number(fp.labPracticalFee) || 0, billingFrequency: 'Semester Wise', isRecurring: true },
      { head: 'Examination Fee', amount: Number(fp.examFee) || 0, billingFrequency: 'Semester Wise', isRecurring: true }
    ].filter(i => i.amount > 0);

    setForm(prev => ({
      ...prev,
      offeringId: off._id,
      programId: off.programId?._id || off.programId || prev.programId,
      programName: off.programName || prev.programName,
      sessionId: off.sessionId?._id || off.sessionId || prev.sessionId,
      sessionName: off.sessionName || prev.sessionName,
      academicYear: String(off.sessionYear || prev.academicYear),
      semesterOrYear: off.duration || prev.semesterOrYear,
      name: `${off.programName} (${off.sessionName || off.sessionYear}) Fee Structure`,
      items: newItems.length > 0 ? newItems : prev.items
    }));
  };

  const addItemRow = () => {
    setForm(prev => ({
      ...prev,
      items: [...prev.items, { feeTypeId: '', head: '', amount: 0, billingFrequency: prev.billingFrequency, isRecurring: prev.billingFrequency !== 'One Time' }]
    }));
  };

  const updateItemRow = (idx, field, val) => {
    setForm(prev => {
      const next = [...prev.items];
      const row = { ...next[idx], [field]: val };
      if (field === 'feeTypeId') {
        const matched = feeTypes.find(ft => String(ft._id) === String(val));
        if (matched) {
          row.head = matched.name;
          row.billingFrequency = matched.billingFrequency || prev.billingFrequency;
          row.isRecurring = matched.billingFrequency === 'One Time' ? false : matched.isRecurring !== false;
          if (!row.amount && matched.defaultAmount) row.amount = Number(matched.defaultAmount);
        }
      }
      if (field === 'billingFrequency') {
        row.isRecurring = val === 'One Time' ? false : true;
      }
      next[idx] = row;
      return { ...prev, items: next };
    });
  };

  const removeItemRow = (idx) => {
    setForm(prev => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((_, i) => i !== idx) : prev.items
    }));
  };

  const totals = useMemo(() => {
    const total = form.items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const recurring = form.items.filter(i => i.isRecurring && i.billingFrequency !== 'One Time').reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const oneTime = total - recurring;
    return { total, recurring, oneTime };
  }, [form.items]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.programName.trim()) {
      return showToast('error', 'Structure Name and Program Name are required.');
    }
    try {
      setSaving(true);
      const res = editingItem
        ? await api.put(`/fees/structure/${editingItem._id}`, form)
        : await api.post('/fees/structure', form);
      if (res?.success) {
        showToast('success', res.message || 'Fee Structure saved!');
        setIsModalOpen(false);
        loadData();
      }
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Failed to save fee structure');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (st) => {
    try {
      const res = await api.put(`/fees/structure/${st._id}`, { isActive: !st.isActive });
      if (res?.success) {
        showToast('success', `${st.name} is now ${!st.isActive ? 'Active' : 'Inactive'}.`);
        loadData();
      }
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Status update failed');
    }
  };

  const handleDelete = async (st) => {
    if (!confirm(`Delete fee structure "${st.name}"?`)) return;
    try {
      const res = await api.delete(`/fees/structure/${st._id}`);
      if (res?.success) {
        showToast('success', 'Fee Structure deleted.');
        loadData();
      }
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Cannot delete assigned structure — deactivate instead.');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return structures.filter(s => {
      const matchQ = !q || `${s.name} ${s.code} ${s.programName} ${s.sessionName}`.toLowerCase().includes(q);
      const matchProg = filterProgram === 'ALL' || s.programName === filterProgram;
      const matchStatus = filterStatus === 'ALL' || (filterStatus === 'ACTIVE' ? s.isActive : !s.isActive);
      return matchQ && matchProg && matchStatus;
    });
  }, [structures, search, filterProgram, filterStatus]);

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
            <Layers className="h-6 w-6 text-[#084A86]" />
            Program Fee Structures & Plans
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Define program-specific fee breakdowns per academic session, billing frequency, due dates, and late fine policies.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/fees/assignments">
            <Button variant="outline" className="h-9 text-xs font-bold rounded-xl border-[#084A86]/30 text-[#084A86]">
              <Users className="h-3.5 w-3.5 mr-1.5" /> Student Fee Assignments
            </Button>
          </Link>
          <Button onClick={openCreateModal} className="h-9 bg-[#084A86] hover:bg-[#063968] text-white text-xs font-bold rounded-xl">
            <Plus className="h-4 w-4 mr-1" /> Create Fee Structure
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search fee plan, code, program, or session..." className="pl-9 h-9 text-xs rounded-xl" />
        </div>
        <select value={filterProgram} onChange={e => setFilterProgram(e.target.value)} className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-semibold">
          <option value="ALL">All Programs</option>
          {Array.from(new Set(structures.map(s => s.programName).filter(Boolean))).map(p => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-semibold">
          <option value="ALL">All Status</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </div>

      {/* Structures List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-zinc-500 text-xs">Loading fee structures...</div>
        ) : filtered.length === 0 ? (
          <div className="col-span-full bg-white border border-zinc-200 rounded-2xl p-10 text-center text-zinc-500 text-xs">
            No Fee Structures match your filters. Click &ldquo;Create Fee Structure&rdquo; to add one.
          </div>
        ) : (
          filtered.map(st => (
            <div key={st._id} className={`bg-white border rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4 ${st.isActive ? 'border-zinc-200' : 'border-zinc-200 opacity-70'}`}>
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-zinc-950">{st.name}</h3>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200">{st.code}</span>
                    </div>
                    <p className="text-xs text-[#084A86] font-semibold mt-1">
                      {st.programName} &bull; {st.sessionName || st.academicYear} {st.semesterOrYear ? `(${st.semesterOrYear})` : ''}
                    </p>
                  </div>
                  <button type="button" onClick={() => handleToggleActive(st)} className="cursor-pointer shrink-0">
                    {st.isActive ? <ToggleRight className="h-7 w-7 text-emerald-600" /> : <ToggleLeft className="h-7 w-7 text-zinc-400" />}
                  </button>
                </div>

                {/* Line Items */}
                <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 divide-y divide-zinc-200/60">
                  {(st.items || []).map((it, idx) => (
                    <div key={idx} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-zinc-800">{it.head}</span>
                        <span className="ml-2 text-[10px] text-zinc-500">
                          {it.billingFrequency || st.billingFrequency} ({it.isRecurring ? 'Recurring' : 'One-Time'})
                        </span>
                      </div>
                      <span className="font-mono font-bold text-zinc-900">Rs. {Number(it.amount || 0).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="font-bold text-zinc-950">
                    Total Plan: Rs. {Number(st.totalAmount || 0).toLocaleString()}
                    <span className="ml-2 text-[11px] font-medium text-zinc-500">({st.billingFrequency})</span>
                  </div>
                  <div className="text-[11px] text-zinc-500 flex items-center gap-3">
                    <span><Calendar className="h-3 w-3 inline mr-1" />Due Day: {st.dueDayOfMonth || 10}</span>
                    <span><Users className="h-3 w-3 inline mr-1" />{st.assignedStudentsCount || 0} Assigned</span>
                    {st.lateFineConfig?.enabled && (
                      <span className="text-amber-700 font-semibold">
                        Fine: Rs. {st.lateFineConfig.amount} ({st.lateFineConfig.type})
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" onClick={() => openEditModal(st)} className="h-8 px-2.5 text-[#084A86] text-xs font-semibold">
                    <Edit2 className="h-3.5 w-3.5 mr-1" /> Edit
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => handleDelete(st)} className="h-8 px-2 text-rose-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full border border-zinc-200 shadow-2xl my-8 overflow-hidden">
            <div className="p-4 border-b border-zinc-100 flex items-center justify-between bg-zinc-50">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[#084A86]" />
                <h2 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">
                  {editingItem ? 'Edit Fee Structure' : 'Create Program Fee Structure'}
                </h2>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="text-zinc-400 hover:text-zinc-700"><X className="h-5 w-5" /></button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto text-xs">
              {offerings.length > 0 && !editingItem && (
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-1.5">
                  <Label className="text-[11px] font-bold text-[#084A86] uppercase">Quick Load from Program Offering</Label>
                  <select
                    value={form.offeringId}
                    onChange={e => handleOfferingPick(e.target.value)}
                    className="flex h-9 w-full rounded-xl border border-blue-200 bg-white px-3 text-xs font-semibold text-zinc-900"
                  >
                    <option value="">-- Optional: Pick an existing Program Offering --</option>
                    {offerings.map(o => (
                      <option key={o._id} value={o._id}>
                        {o.programName} — {o.sessionName} ({o.duration})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Structure Name *</Label>
                  <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. FSC Nursing 2026 Plan" required className="rounded-xl text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Unique Code</Label>
                  <Input value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="Auto-generated if blank" className="rounded-xl text-xs font-mono uppercase" />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold">Program *</Label>
                  <select
                    value={form.programName}
                    onChange={e => {
                      const p = programs.find(pr => pr.name === e.target.value);
                      setForm({ ...form, programName: e.target.value, programId: p?._id || '' });
                    }}
                    className="flex h-9 w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-semibold"
                    required
                  >
                    <option value="">Select Program</option>
                    {programs.map(p => <option key={p._id} value={p.name}>{p.name}</option>)}
                    {form.programName && !programs.some(p => p.name === form.programName) && (
                      <option value={form.programName}>{form.programName}</option>
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold">Academic Session</Label>
                  <select
                    value={form.sessionName}
                    onChange={e => {
                      const s = sessions.find(ss => ss.name === e.target.value);
                      setForm({
                        ...form,
                        sessionName: e.target.value,
                        sessionId: s?._id || '',
                        academicYear: String(s?.year || form.academicYear)
                      });
                    }}
                    className="flex h-9 w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-semibold"
                  >
                    <option value="">All / Flexible Session</option>
                    {sessions.map(s => <option key={s._id} value={s.name}>{s.name}</option>)}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold">Billing Frequency</Label>
                  <select value={form.billingFrequency} onChange={e => setForm({ ...form, billingFrequency: e.target.value })} className="flex h-9 w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-semibold">
                    {BILLING_FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold">Associated Fee Group</Label>
                  <select value={form.feeGroupId} onChange={e => setForm({ ...form, feeGroupId: e.target.value })} className="flex h-9 w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-semibold">
                    <option value="">Select Group</option>
                    {groups.map(g => <option key={g._id} value={g._id}>{g.name}</option>)}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold">Semester / Year</Label>
                  <Input value={form.semesterOrYear} onChange={e => setForm({ ...form, semesterOrYear: e.target.value })} placeholder="e.g. Semester 1 or Year 1" className="rounded-xl text-xs" />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold">Monthly Due Day (1–28)</Label>
                  <Input type="number" min="1" max="28" value={form.dueDayOfMonth} onChange={e => setForm({ ...form, dueDayOfMonth: e.target.value })} className="rounded-xl text-xs font-mono" />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold">Billing Start Date</Label>
                  <Input type="date" value={form.billingStartDate} onChange={e => setForm({ ...form, billingStartDate: e.target.value })} className="rounded-xl text-xs" />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold">Billing End Date</Label>
                  <Input type="date" value={form.billingEndDate} onChange={e => setForm({ ...form, billingEndDate: e.target.value })} className="rounded-xl text-xs" />
                </div>
              </div>

              {/* Fee Type Line Items */}
              <div className="border border-zinc-200 rounded-xl p-3.5 space-y-3 bg-zinc-50/60">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-zinc-900 uppercase tracking-wider">Fee Heads & Amounts</span>
                  <Button type="button" size="sm" variant="outline" onClick={addItemRow} className="h-7 text-xs rounded-lg">
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add Fee Head
                  </Button>
                </div>

                <div className="space-y-2">
                  {form.items.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded-xl border border-zinc-200">
                      <div className="col-span-12 sm:col-span-4">
                        <select
                          value={item.feeTypeId || ''}
                          onChange={e => updateItemRow(idx, 'feeTypeId', e.target.value)}
                          className="h-8 w-full rounded-lg border border-zinc-300 px-2 text-xs"
                        >
                          <option value="">Custom / Manual Head</option>
                          {feeTypes.map(ft => <option key={ft._id} value={ft._id}>{ft.name}</option>)}
                        </select>
                      </div>
                      <div className="col-span-6 sm:col-span-3">
                        <Input
                          value={item.head}
                          onChange={e => updateItemRow(idx, 'head', e.target.value)}
                          placeholder="Head name"
                          className="h-8 text-xs rounded-lg"
                          required
                        />
                      </div>
                      <div className="col-span-6 sm:col-span-2">
                        <Input
                          type="number"
                          min="0"
                          value={item.amount}
                          onChange={e => updateItemRow(idx, 'amount', Number(e.target.value) || 0)}
                          placeholder="Amount"
                          className="h-8 text-xs font-mono rounded-lg"
                          required
                        />
                      </div>
                      <div className="col-span-9 sm:col-span-2">
                        <select
                          value={item.billingFrequency || 'Monthly'}
                          onChange={e => updateItemRow(idx, 'billingFrequency', e.target.value)}
                          className="h-8 w-full rounded-lg border border-zinc-300 px-1.5 text-[11px]"
                        >
                          {BILLING_FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
                        </select>
                      </div>
                      <div className="col-span-3 sm:col-span-1 text-right">
                        <Button type="button" size="sm" variant="ghost" onClick={() => removeItemRow(idx)} className="h-8 w-8 p-0 text-rose-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap justify-between items-center text-xs pt-2 border-t border-zinc-200 font-semibold">
                  <span>Recurring: Rs. {totals.recurring.toLocaleString()} &bull; One-Time: Rs. {totals.oneTime.toLocaleString()}</span>
                  <span className="text-sm font-black text-[#084A86]">Total Structure: Rs. {totals.total.toLocaleString()}</span>
                </div>
              </div>

              {/* Late Fine Configuration */}
              <div className="border border-zinc-200 rounded-xl p-3.5 space-y-2.5">
                <label className="flex items-center gap-2 font-bold text-zinc-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.lateFineConfig?.enabled}
                    onChange={e => setForm(prev => ({
                      ...prev,
                      lateFineConfig: { ...prev.lateFineConfig, enabled: e.target.checked }
                    }))}
                  />
                  Enable Automatic Late Fine Rule
                </label>

                {form.lateFineConfig?.enabled && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    <div>
                      <Label className="text-[11px] font-bold">Fine Type</Label>
                      <select
                        value={form.lateFineConfig.type}
                        onChange={e => setForm(prev => ({ ...prev, lateFineConfig: { ...prev.lateFineConfig, type: e.target.value } }))}
                        className="flex h-8 w-full rounded-lg border border-zinc-300 px-2 text-xs"
                      >
                        <option value="Fixed">Fixed Amount</option>
                        <option value="PerDay">Per Day Late</option>
                      </select>
                    </div>
                    <div>
                      <Label className="text-[11px] font-bold">Amount (Rs.)</Label>
                      <Input
                        type="number"
                        min="0"
                        value={form.lateFineConfig.amount}
                        onChange={e => setForm(prev => ({ ...prev, lateFineConfig: { ...prev.lateFineConfig, amount: Number(e.target.value) || 0 } }))}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] font-bold">Max Fine Cap</Label>
                      <Input
                        type="number"
                        min="0"
                        value={form.lateFineConfig.maxFine}
                        onChange={e => setForm(prev => ({ ...prev, lateFineConfig: { ...prev.lateFineConfig, maxFine: Number(e.target.value) || 0 } }))}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] font-bold">Grace Days</Label>
                      <Input
                        type="number"
                        min="0"
                        value={form.lateFineConfig.graceDays}
                        onChange={e => setForm(prev => ({ ...prev, lateFineConfig: { ...prev.lateFineConfig, graceDays: Number(e.target.value) || 0 } }))}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} className="rounded-xl text-xs h-9">Cancel</Button>
                <Button type="submit" disabled={saving} className="bg-[#084A86] hover:bg-[#063968] text-white text-xs font-bold h-9 rounded-xl px-5">
                  {saving ? 'Saving...' : editingItem ? 'Update Structure' : 'Create Fee Structure'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
