'use client';

import Link from 'next/link';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ChevronRight,
  Search,
  Trash2,
  Edit2,
  Tag,
  X,
  Eye,
  Plus,
  CheckCircle2,
  AlertCircle,
  ToggleLeft,
  ToggleRight,
  Repeat,
  CircleDot,
  RefreshCw
} from 'lucide-react';
import TableExportToolbar from '@/components/ui/TableExportToolbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import api from '@/services/api';

const BILLING_FREQUENCIES = [
  'Monthly',
  'One Time',
  'Quarterly',
  'Semester Wise',
  'Annual',
  'Custom'
];

export default function FeesTypePage() {
  const [types, setTypes] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [filterGroup, setFilterGroup] = useState('ALL');
  const [filterFreq, setFilterFreq] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Create Form State
  const [form, setForm] = useState({
    name: '',
    code: '',
    feesGroup: '',
    billingFrequency: 'Monthly',
    isRecurring: true,
    defaultAmount: '',
    description: ''
  });

  // Edit & View Modals
  const [editingType, setEditingType] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    code: '',
    feesGroup: '',
    billingFrequency: 'Monthly',
    isRecurring: true,
    defaultAmount: '',
    description: '',
    isActive: true
  });
  const [viewingType, setViewingType] = useState(null);

  const showToast = useCallback((type, msg) => {
    setToast({ type, msg });
    setTimeout(() => {
      setToast(prev => (prev?.msg === msg ? null : prev));
    }, 4500);
  }, []);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [typeRes, groupRes] = await Promise.all([
        api.get('/fees/type?limit=500'),
        api.get('/fees/group?limit=200')
      ]);
      if (typeRes?.success && Array.isArray(typeRes.data)) setTypes(typeRes.data);
      if (groupRes?.success && Array.isArray(groupRes.data)) setGroups(groupRes.data);
    } catch (error) {
      console.error('Error fetching fees types:', error);
      showToast('error', error?.response?.data?.message || 'Failed to load fee types');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleFrequencyChange = (setter, freq) => {
    setter(prev => ({
      ...prev,
      billingFrequency: freq,
      isRecurring: freq === 'One Time' ? false : true
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.feesGroup) {
      showToast('error', 'Fee Type Name and Fees Group are required.');
      return;
    }
    try {
      setSubmitting(true);
      const res = await api.post('/fees/type', {
        name: form.name.trim(),
        code: form.code.trim() || undefined,
        feesGroup: form.feesGroup,
        billingFrequency: form.billingFrequency,
        isRecurring: form.billingFrequency === 'One Time' ? false : form.isRecurring,
        defaultAmount: Number(form.defaultAmount) || 0,
        description: form.description.trim()
      });
      if (res?.success) {
        setForm({
          name: '',
          code: '',
          feesGroup: '',
          billingFrequency: 'Monthly',
          isRecurring: true,
          defaultAmount: '',
          description: ''
        });
        showToast('success', res.message || 'Fee type created successfully!');
        fetchData();
      }
    } catch (error) {
      showToast('error', error?.response?.data?.message || error.message || 'Failed to save fee type');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (t) => {
    setEditingType(t);
    setEditForm({
      name: t.name || '',
      code: t.code || '',
      feesGroup: t.feesGroup?._id || t.feesGroup || '',
      billingFrequency: t.billingFrequency || 'Monthly',
      isRecurring: t.billingFrequency === 'One Time' ? false : (t.isRecurring !== false),
      defaultAmount: t.defaultAmount !== undefined ? String(t.defaultAmount) : '0',
      description: t.description || '',
      isActive: t.isActive !== false
    });
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editForm.name.trim() || !editForm.feesGroup) {
      showToast('error', 'Fee Type Name and Fees Group are required.');
      return;
    }
    try {
      setSubmitting(true);
      const res = await api.put(`/fees/type/${editingType._id}`, {
        name: editForm.name.trim(),
        code: editForm.code.trim(),
        feesGroup: editForm.feesGroup,
        billingFrequency: editForm.billingFrequency,
        isRecurring: editForm.billingFrequency === 'One Time' ? false : editForm.isRecurring,
        defaultAmount: Number(editForm.defaultAmount) || 0,
        description: editForm.description.trim(),
        isActive: editForm.isActive
      });
      if (res?.success) {
        setEditingType(null);
        showToast('success', 'Fee type updated successfully.');
        fetchData();
      }
    } catch (error) {
      showToast('error', error?.response?.data?.message || error.message || 'Failed to update fee type');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item) => {
    try {
      const nextState = !(item.isActive !== false);
      const res = await api.put(`/fees/type/${item._id}`, { isActive: nextState });
      if (res?.success) {
        showToast('success', `"${item.name}" is now ${nextState ? 'Active' : 'Inactive'}.`);
        fetchData();
      }
    } catch (error) {
      showToast('error', error?.response?.data?.message || 'Status toggle failed');
    }
  };

  const handleDelete = async (item) => {
    if (!confirm(`Delete fee type "${item.name}"? (Types already referenced in invoices are protected.)`)) return;
    try {
      const res = await api.delete(`/fees/type/${item._id}`);
      if (res?.success) {
        showToast('success', 'Fee type deleted successfully.');
        fetchData();
      }
    } catch (error) {
      showToast('error', error?.response?.data?.message || 'Cannot delete referenced fee type — deactivate instead.');
    }
  };

  const filteredTypes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return types.filter(t => {
      const matchSearch =
        !q ||
        (t.name || '').toLowerCase().includes(q) ||
        (t.code || '').toLowerCase().includes(q) ||
        (t.feesGroup?.name || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q);
      const grpId = String(t.feesGroup?._id || t.feesGroup || '');
      const matchGroup = filterGroup === 'ALL' || grpId === filterGroup;
      const matchFreq = filterFreq === 'ALL' || (t.billingFrequency || 'Monthly') === filterFreq;
      const active = t.isActive !== false;
      const matchStatus =
        filterStatus === 'ALL' ||
        (filterStatus === 'ACTIVE' && active) ||
        (filterStatus === 'INACTIVE' && !active);
      return matchSearch && matchGroup && matchFreq && matchStatus;
    });
  }, [types, search, filterGroup, filterFreq, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filteredTypes.length / pageSize));
  const paginatedTypes = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredTypes.slice(start, start + pageSize);
  }, [filteredTypes, page, totalPages]);

  const groupOptions = useMemo(
    () => groups.filter(g => g.isActive !== false).map(g => ({ label: `${g.name}${g.code ? ` (${g.code})` : ''}`, value: g._id })),
    [groups]
  );

  return (
    <div className="space-y-6 pb-12">
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl text-xs font-bold text-white animate-in fade-in slide-in-from-top-3 ${toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'}`}>
          {toast.type === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 flex items-center gap-2">
            <Tag className="h-6 w-6 text-[#084A86]" />
            Fees Type Master
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Configure fee heads, billing frequencies (One-Time vs Recurring), unique codes, and group associations.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-zinc-500 font-medium">
          <Link href="/dashboard" className="hover:text-zinc-900">Dashboard</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link href="/dashboard/fees" className="hover:text-zinc-900">Fees</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="text-zinc-950 font-bold">Fees Type</span>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-zinc-500">Total Fee Types</p>
          <p className="text-2xl font-black text-zinc-950 mt-1">{types.length}</p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-zinc-500">Active Heads</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">{types.filter(t => t.isActive !== false).length}</p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-zinc-500">Recurring Heads</p>
          <p className="text-2xl font-black text-[#084A86] mt-1">{types.filter(t => t.isRecurring !== false && t.billingFrequency !== 'One Time').length}</p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-zinc-500">One-Time Heads</p>
          <p className="text-2xl font-black text-amber-600 mt-1">{types.filter(t => !t.isRecurring || t.billingFrequency === 'One Time').length}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left Form: Add Fee Type */}
        <div className="xl:col-span-1">
          <div className="bg-white border border-zinc-200 shadow-xs rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-zinc-100 bg-zinc-50/50 flex items-center justify-between">
              <h2 className="text-sm font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#084A86]" /> Create Fees Type
              </h2>
            </div>
            <form className="p-5 space-y-3.5" onSubmit={handleSubmit}>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Type Name <span className="text-rose-500">*</span></Label>
                <Input
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Monthly Tuition Fee, Lab Fee"
                  className="bg-white border-zinc-300 text-sm rounded-xl"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Unique Code</Label>
                  <Input
                    value={form.code}
                    onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="Auto if empty"
                    className="bg-white border-zinc-300 text-xs font-mono uppercase rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Default Amount (Rs.)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={form.defaultAmount}
                    onChange={e => setForm({ ...form, defaultAmount: e.target.value })}
                    placeholder="e.g. 8000"
                    className="bg-white border-zinc-300 text-xs font-mono rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Fees Group <span className="text-rose-500">*</span></Label>
                <SearchableSelect
                  name="feesGroup"
                  value={form.feesGroup}
                  onChange={(val) => setForm({ ...form, feesGroup: val?.target ? val.target.value : val })}
                  placeholder="Select Fees Group *"
                  options={groupOptions}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Billing Frequency</Label>
                  <select
                    value={form.billingFrequency}
                    onChange={e => handleFrequencyChange(setForm, e.target.value)}
                    className="flex h-9 w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-900"
                  >
                    {BILLING_FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Nature</Label>
                  <button
                    type="button"
                    disabled={form.billingFrequency === 'One Time'}
                    onClick={() => setForm(prev => ({ ...prev, isRecurring: !prev.isRecurring }))}
                    className={`flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-colors ${
                      form.billingFrequency === 'One Time' || !form.isRecurring
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-blue-50 border-blue-200 text-[#084A86]'
                    }`}
                  >
                    {form.billingFrequency === 'One Time' || !form.isRecurring ? (
                      <><CircleDot className="h-3.5 w-3.5" /> One-Time</>
                    ) : (
                      <><Repeat className="h-3.5 w-3.5" /> Recurring</>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Description</Label>
                <textarea
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  placeholder="Billing policy or ledger description..."
                  className="flex min-h-[75px] w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-zinc-950 text-xs focus:outline-none focus:ring-2 focus:ring-[#084A86]"
                />
              </div>

              <Button
                disabled={submitting}
                type="submit"
                className="w-full bg-[#084A86] hover:bg-[#063968] text-white font-bold text-xs h-10 rounded-xl shadow-xs cursor-pointer"
              >
                {submitting ? 'SAVING...' : 'SAVE FEES TYPE'}
              </Button>
            </form>
          </div>
        </div>

        {/* Right Table */}
        <div className="xl:col-span-2">
          <div className="bg-white border border-zinc-200 shadow-xs rounded-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-zinc-100 space-y-3 bg-zinc-50/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">Fees Type Registry</h2>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#084A86] border border-blue-200">
                    {filteredTypes.length} Records
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={fetchData} className="h-8 text-xs rounded-xl">
                    <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} /> Sync
                  </Button>
                  <TableExportToolbar />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <div className="relative sm:col-span-2">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                  <Input
                    placeholder="Search name, code, group..."
                    value={search}
                    onChange={e => { setSearch(e.target.value); setPage(1); }}
                    className="pl-8 h-8 bg-white border-zinc-300 text-xs rounded-xl"
                  />
                </div>
                <select
                  value={filterGroup}
                  onChange={e => { setFilterGroup(e.target.value); setPage(1); }}
                  className="h-8 rounded-xl border border-zinc-300 bg-white px-2 text-xs font-medium text-zinc-800"
                >
                  <option value="ALL">All Groups</option>
                  {groups.map(g => <option key={g._id} value={g._id}>{g.name}</option>)}
                </select>
                <div className="flex gap-2">
                  <select
                    value={filterFreq}
                    onChange={e => { setFilterFreq(e.target.value); setPage(1); }}
                    className="h-8 flex-1 rounded-xl border border-zinc-300 bg-white px-2 text-xs font-medium text-zinc-800"
                  >
                    <option value="ALL">All Freq</option>
                    {BILLING_FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <select
                    value={filterStatus}
                    onChange={e => { setFilterStatus(e.target.value); setPage(1); }}
                    className="h-8 rounded-xl border border-zinc-300 bg-white px-2 text-xs font-medium text-zinc-800"
                  >
                    <option value="ALL">Status</option>
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] text-zinc-700 uppercase font-bold bg-zinc-50 border-b border-zinc-200">
                  <tr>
                    <th className="px-4 py-3">Fee Type & Code</th>
                    <th className="px-4 py-3">Group</th>
                    <th className="px-4 py-3">Frequency</th>
                    <th className="px-4 py-3 text-right">Default</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loading ? (
                    <tr><td colSpan={6} className="px-4 py-10 text-center text-zinc-500">Loading fee types...</td></tr>
                  ) : paginatedTypes.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-10 text-center text-zinc-500">No Fee Types match the selected filters.</td></tr>
                  ) : (
                    paginatedTypes.map(item => {
                      const active = item.isActive !== false;
                      return (
                        <tr key={item._id} className={`hover:bg-zinc-50/80 transition-colors ${!active ? 'opacity-65 bg-zinc-50/50' : ''}`}>
                          <td className="px-4 py-3">
                            <div className="font-bold text-zinc-950 text-sm">{item.name}</div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200">
                                {item.code || 'LEGACY'}
                              </span>
                              {item.invoiceUsageCount > 0 && (
                                <span className="text-[10px] font-semibold text-emerald-700">
                                  Used in {item.invoiceUsageCount} invoice{item.invoiceUsageCount > 1 ? 's' : ''}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-100 text-zinc-800 border border-zinc-200">
                              {item.feesGroup?.name || 'General'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-zinc-800">{item.billingFrequency || 'Monthly'}</div>
                            <span className={`text-[10px] font-bold ${item.isRecurring ? 'text-[#084A86]' : 'text-amber-700'}`}>
                              {item.isRecurring ? 'Recurring' : 'One-Time'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-zinc-900">
                            {Number(item.defaultAmount || 0) > 0 ? `Rs. ${Number(item.defaultAmount).toLocaleString()}` : 'Configurable'}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleActive(item)}
                              title={active ? 'Deactivate Fee Type' : 'Activate Fee Type'}
                              className="cursor-pointer inline-flex items-center gap-1"
                            >
                              {active ? (
                                <ToggleRight className="h-6 w-6 text-emerald-600" />
                              ) : (
                                <ToggleLeft className="h-6 w-6 text-zinc-400" />
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                            <Button onClick={() => setViewingType(item)} variant="ghost" size="sm" className="h-8 px-2 text-zinc-600 hover:bg-zinc-100">
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button onClick={() => handleOpenEdit(item)} variant="ghost" size="sm" className="h-8 px-2 text-[#084A86] hover:bg-blue-50">
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button onClick={() => handleDelete(item)} variant="ghost" size="sm" className="h-8 px-2 text-rose-600 hover:bg-rose-50">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-zinc-100 bg-zinc-50/70 flex items-center justify-between text-xs text-zinc-500">
              <span>Showing {paginatedTypes.length} of {filteredTypes.length} fee types</span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  className="h-7 px-2.5 text-xs"
                >
                  Prev
                </Button>
                <span className="font-semibold text-zinc-800 px-2">Page {Math.min(page, totalPages)} / {totalPages}</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  className="h-7 px-2.5 text-xs"
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* View Details Modal */}
      {viewingType && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-zinc-200 shadow-xl overflow-hidden p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="font-bold text-base text-zinc-950">{viewingType.name}</h3>
                <span className="font-mono text-xs text-zinc-500">{viewingType.code}</span>
              </div>
              <button onClick={() => setViewingType(null)} className="text-zinc-400 hover:text-zinc-700"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200">
                <span className="text-zinc-400 block">Fees Group</span>
                <strong className="text-zinc-900">{viewingType.feesGroup?.name || 'General'}</strong>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200">
                <span className="text-zinc-400 block">Billing Frequency</span>
                <strong className="text-zinc-900">{viewingType.billingFrequency || 'Monthly'}</strong>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200">
                <span className="text-zinc-400 block">Type Nature</span>
                <strong className="text-[#084A86]">{viewingType.isRecurring ? 'Recurring' : 'One-Time'}</strong>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200">
                <span className="text-zinc-400 block">Invoice References</span>
                <strong className="text-emerald-700">{viewingType.invoiceUsageCount || 0} invoices</strong>
              </div>
            </div>
            <div className="text-xs text-zinc-600">
              <strong className="block text-zinc-800 mb-1">Description</strong>
              {viewingType.description || 'No additional description.'}
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingType && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-zinc-200 shadow-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/50">
              <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">Edit Fees Type</h3>
              <button onClick={() => setEditingType(null)} className="text-zinc-400 hover:text-zinc-600 p-1 rounded-lg">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleUpdate} className="p-5 space-y-3.5">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Type Name *</Label>
                <Input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} required className="rounded-xl text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Code</Label>
                  <Input value={editForm.code} onChange={e => setEditForm({ ...editForm, code: e.target.value.toUpperCase() })} className="rounded-xl text-xs font-mono uppercase" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Default Amount</Label>
                  <Input type="number" min="0" value={editForm.defaultAmount} onChange={e => setEditForm({ ...editForm, defaultAmount: e.target.value })} className="rounded-xl text-xs font-mono" />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Fees Group *</Label>
                <SearchableSelect
                  name="editFeesGroup"
                  value={editForm.feesGroup}
                  onChange={(val) => setEditForm({ ...editForm, feesGroup: val?.target ? val.target.value : val })}
                  placeholder="Select Fees Group *"
                  options={groups.map(g => ({ label: g.name, value: g._id }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Billing Frequency</Label>
                  <select
                    value={editForm.billingFrequency}
                    onChange={e => handleFrequencyChange(setEditForm, e.target.value)}
                    className="flex h-9 w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-semibold"
                  >
                    {BILLING_FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Status</Label>
                  <select
                    value={editForm.isActive ? 'active' : 'inactive'}
                    onChange={e => setEditForm({ ...editForm, isActive: e.target.value === 'active' })}
                    className="flex h-9 w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-semibold"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Description</Label>
                <textarea
                  value={editForm.description}
                  onChange={e => setEditForm({ ...editForm, description: e.target.value })}
                  className="flex min-h-[75px] w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingType(null)} className="rounded-xl text-xs h-9">Cancel</Button>
                <Button type="submit" disabled={submitting} className="bg-[#084A86] hover:bg-[#063968] text-white text-xs font-bold h-9 rounded-xl px-5">
                  {submitting ? 'Updating...' : 'Update Type'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
