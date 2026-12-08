'use client';

import Link from 'next/link';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ChevronRight,
  Search,
  Trash2,
  Edit2,
  Layers,
  X,
  Eye,
  Plus,
  CheckCircle2,
  AlertCircle,
  ToggleLeft,
  ToggleRight,
  Info
} from 'lucide-react';
import TableExportToolbar from '@/components/ui/TableExportToolbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import api from '@/services/api';

export default function FeesGroupPage() {
  const [groups, setGroups] = useState([]);
  const [allFeeTypes, setAllFeeTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Create Form
  const [form, setForm] = useState({ name: '', code: '', description: '', feeTypeIds: [] });

  // Edit & View Modals
  const [editingGroup, setEditingGroup] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', code: '', description: '', isActive: true, feeTypeIds: [] });
  const [viewingGroup, setViewingGroup] = useState(null);

  const showToast = useCallback((type, msg) => {
    setToast({ type, msg });
    setTimeout(() => {
      setToast(prev => (prev?.msg === msg ? null : prev));
    }, 4500);
  }, []);

  const fetchGroups = useCallback(async () => {
    try {
      setLoading(true);
      const [gRes, tRes] = await Promise.all([
        api.get('/fees/group?limit=200'),
        api.get('/fees/type?limit=500')
      ]);
      if (gRes?.success && Array.isArray(gRes.data)) setGroups(gRes.data);
      if (tRes?.success && Array.isArray(tRes.data)) setAllFeeTypes(tRes.data);
    } catch (error) {
      console.error('Error fetching groups:', error);
      showToast('error', 'Failed to fetch fee groups');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchGroups();
  }, [fetchGroups]);

  const toggleFeeTypeSelection = (setter, id) => {
    setter(prev => ({
      ...prev,
      feeTypeIds: prev.feeTypeIds.includes(id)
        ? prev.feeTypeIds.filter(x => x !== id)
        : [...prev.feeTypeIds, id]
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return showToast('error', 'Group name is required.');
    try {
      setSubmitting(true);
      const res = await api.post('/fees/group', {
        name: form.name.trim(),
        code: form.code.trim() || undefined,
        description: form.description.trim(),
        feeTypeIds: form.feeTypeIds
      });
      if (res?.success) {
        setForm({ name: '', code: '', description: '', feeTypeIds: [] });
        showToast('success', res.message || 'Fee group created successfully.');
        fetchGroups();
      }
    } catch (error) {
      showToast('error', error?.response?.data?.message || error.message || 'Failed to save fee group');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (group) => {
    setEditingGroup(group);
    setEditForm({
      name: group.name || '',
      code: group.code || '',
      description: group.description || '',
      isActive: group.isActive !== false,
      feeTypeIds: Array.isArray(group.feeTypes) ? group.feeTypes.map(ft => ft._id) : []
    });
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editForm.name.trim()) return showToast('error', 'Group name is required.');
    try {
      setSubmitting(true);
      const res = await api.put(`/fees/group/${editingGroup._id}`, {
        name: editForm.name.trim(),
        code: editForm.code.trim(),
        description: editForm.description.trim(),
        isActive: editForm.isActive,
        feeTypeIds: editForm.feeTypeIds
      });
      if (res?.success) {
        setEditingGroup(null);
        showToast('success', 'Fee group updated successfully.');
        fetchGroups();
      }
    } catch (error) {
      showToast('error', error?.response?.data?.message || error.message || 'Failed to update group');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (group) => {
    try {
      const next = !(group.isActive !== false);
      const res = await api.put(`/fees/group/${group._id}`, { isActive: next });
      if (res?.success) {
        showToast('success', `"${group.name}" is now ${next ? 'Active' : 'Inactive'}.`);
        fetchGroups();
      }
    } catch (error) {
      showToast('error', error?.response?.data?.message || 'Status toggle failed');
    }
  };

  const handleDelete = async (group) => {
    if (!confirm(`Delete fee group "${group.name}"? (Groups with linked fee types/structures are protected.)`)) return;
    try {
      const res = await api.delete(`/fees/group/${group._id}`);
      if (res?.success) {
        showToast('success', 'Fee group deleted.');
        fetchGroups();
      }
    } catch (error) {
      showToast('error', error?.response?.data?.message || 'Cannot delete referenced fee group');
    }
  };

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.filter(g => {
      const matchSearch =
        !q ||
        (g.name || '').toLowerCase().includes(q) ||
        (g.code || '').toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q);
      const active = g.isActive !== false;
      const matchStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && active) ||
        (statusFilter === 'INACTIVE' && !active);
      return matchSearch && matchStatus;
    });
  }, [groups, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredGroups.length / pageSize));
  const paginatedGroups = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredGroups.slice(start, start + pageSize);
  }, [filteredGroups, page, totalPages]);

  return (
    <div className="space-y-6 pb-12">
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl text-xs font-bold text-white ${toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'}`}>
          {toast.type === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 flex items-center gap-2">
            <Layers className="h-6 w-6 text-[#084A86]" />
            Fees Group Organization
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Organize related Fee Types into logical categories. Actual program amounts and billing schedules are set in{' '}
            <Link href="/dashboard/fees/structure" className="text-[#084A86] font-semibold hover:underline">Fee Structures</Link>.
          </p>
        </div>
        <div className="flex items-center text-xs text-zinc-500 font-medium">
          <Link href="/dashboard" className="hover:text-zinc-900">Dashboard</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <Link href="/dashboard/fees" className="hover:text-zinc-900">Fees</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <span className="text-zinc-950 font-bold">Fees Group</span>
        </div>
      </div>

      {/* Info Banner */}
      <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 flex items-start gap-2.5 text-xs text-[#084A86]">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          <strong>Architecture Separation:</strong> Fee Groups organize Fee Types (heads). To assign program-wise or student-wise amounts and billing cycles, use{' '}
          <Link href="/dashboard/fees/structure" className="underline font-bold">Fee Structures & Student Assignments</Link>.
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left Form */}
        <div className="xl:col-span-1">
          <div className="bg-white border border-zinc-200 shadow-xs rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-zinc-100 bg-zinc-50/50">
              <h2 className="text-sm font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#084A86]" /> Create Fees Group
              </h2>
            </div>
            <form className="p-5 space-y-3.5" onSubmit={handleSubmit}>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Group Name <span className="text-rose-500">*</span></Label>
                <Input
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Semester Academic Fees"
                  className="rounded-xl text-sm"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Unique Group Code</Label>
                <Input
                  value={form.code}
                  onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  placeholder="e.g. GRP-SEM (Auto if blank)"
                  className="rounded-xl text-xs font-mono uppercase"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Description</Label>
                <textarea
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  placeholder="Purpose and scope of this fee group..."
                  className="flex min-h-[75px] w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
                />
              </div>

              {allFeeTypes.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Assign Fee Types (Optional)</Label>
                  <div className="max-h-40 overflow-y-auto border border-zinc-200 rounded-xl p-2 space-y-1 bg-zinc-50/50">
                    {allFeeTypes.map(ft => (
                      <label key={ft._id} className="flex items-center gap-2 text-xs text-zinc-800 px-1.5 py-1 rounded hover:bg-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.feeTypeIds.includes(ft._id)}
                          onChange={() => toggleFeeTypeSelection(setForm, ft._id)}
                          className="rounded border-zinc-300 text-[#084A86]"
                        />
                        <span className="truncate font-medium">{ft.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <Button disabled={submitting} type="submit" className="w-full bg-[#084A86] hover:bg-[#063968] text-white font-bold text-xs h-10 rounded-xl">
                {submitting ? 'SAVING...' : 'SAVE FEES GROUP'}
              </Button>
            </form>
          </div>
        </div>

        {/* Right Table */}
        <div className="xl:col-span-2">
          <div className="bg-white border border-zinc-200 shadow-xs rounded-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50/50">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">Fees Groups</h2>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#084A86] border border-blue-200">
                  {filteredGroups.length} Total
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-44 sm:w-52">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                  <Input
                    placeholder="Search group or code..."
                    value={search}
                    onChange={e => { setSearch(e.target.value); setPage(1); }}
                    className="pl-8 h-8 text-xs rounded-xl"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
                  className="h-8 rounded-xl border border-zinc-300 bg-white px-2 text-xs font-medium"
                >
                  <option value="ALL">All Status</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
                <TableExportToolbar />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] text-zinc-700 uppercase font-bold bg-zinc-50 border-b border-zinc-200">
                  <tr>
                    <th className="px-4 py-3">Group Name & Code</th>
                    <th className="px-4 py-3 text-center">Fee Types</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3 text-center">Active</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loading ? (
                    <tr><td colSpan={5} className="px-4 py-10 text-center text-zinc-500">Loading groups...</td></tr>
                  ) : paginatedGroups.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-10 text-center text-zinc-500">No Fee Groups Found.</td></tr>
                  ) : (
                    paginatedGroups.map(item => {
                      const active = item.isActive !== false;
                      return (
                        <tr key={item._id} className={`hover:bg-zinc-50/80 transition-colors ${!active ? 'opacity-60' : ''}`}>
                          <td className="px-4 py-3">
                            <div className="font-bold text-zinc-950 text-sm">{item.name}</div>
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200">
                              {item.code || 'LEGACY'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => setViewingGroup(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-[#084A86] border border-blue-200 hover:bg-blue-100 cursor-pointer"
                            >
                              {item.feeTypesCount ?? item.feeTypes?.length ?? 0} Types
                            </button>
                          </td>
                          <td className="px-4 py-3 text-zinc-600 max-w-xs truncate">{item.description || '—'}</td>
                          <td className="px-4 py-3 text-center">
                            <button type="button" onClick={() => handleToggleActive(item)} className="cursor-pointer">
                              {active ? <ToggleRight className="h-6 w-6 text-emerald-600" /> : <ToggleLeft className="h-6 w-6 text-zinc-400" />}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                            <Button onClick={() => setViewingGroup(item)} variant="ghost" size="sm" className="h-8 px-2 text-zinc-600">
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button onClick={() => handleOpenEdit(item)} variant="ghost" size="sm" className="h-8 px-2 text-[#084A86]">
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button onClick={() => handleDelete(item)} variant="ghost" size="sm" className="h-8 px-2 text-rose-600">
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

            <div className="px-4 py-3 border-t border-zinc-100 bg-zinc-50/70 flex items-center justify-between text-xs text-zinc-500">
              <span>Showing {paginatedGroups.length} of {filteredGroups.length} groups</span>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} className="h-7 px-2.5 text-xs">Prev</Button>
                <span className="font-semibold text-zinc-800 px-2">Page {Math.min(page, totalPages)} / {totalPages}</span>
                <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} className="h-7 px-2.5 text-xs">Next</Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* View Associated Fee Types Modal */}
      {viewingGroup && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-zinc-200 shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="font-bold text-base text-zinc-950">{viewingGroup.name}</h3>
                <p className="text-xs text-zinc-500">{viewingGroup.code} &bull; {viewingGroup.feeTypes?.length || 0} associated fee types</p>
              </div>
              <button onClick={() => setViewingGroup(null)} className="text-zinc-400 hover:text-zinc-700"><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100">
              {(viewingGroup.feeTypes || []).length === 0 ? (
                <p className="text-xs text-zinc-500 py-6 text-center">No fee types assigned to this group yet.</p>
              ) : (
                viewingGroup.feeTypes.map(ft => (
                  <div key={ft._id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-zinc-900">{ft.name}</span>
                      <span className="ml-2 font-mono text-[10px] text-zinc-500">{ft.code}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-[#084A86] font-semibold">
                      {ft.billingFrequency || 'Monthly'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingGroup && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-zinc-200 shadow-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/50">
              <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">Edit Fees Group</h3>
              <button onClick={() => setEditingGroup(null)} className="text-zinc-400 hover:text-zinc-600 p-1 rounded-lg"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleUpdate} className="p-5 space-y-3.5">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Group Name *</Label>
                <Input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} required className="rounded-xl text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Code</Label>
                  <Input value={editForm.code} onChange={e => setEditForm({ ...editForm, code: e.target.value.toUpperCase() })} className="rounded-xl text-xs font-mono uppercase" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Status</Label>
                  <select value={editForm.isActive ? 'active' : 'inactive'} onChange={e => setEditForm({ ...editForm, isActive: e.target.value === 'active' })} className="flex h-9 w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-semibold">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-800 uppercase">Description</Label>
                <textarea value={editForm.description} onChange={e => setEditForm({ ...editForm, description: e.target.value })} className="flex min-h-[75px] w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs" />
              </div>
              {allFeeTypes.length > 0 && (
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-800 uppercase">Assign Fee Types to Group</Label>
                  <div className="max-h-36 overflow-y-auto border border-zinc-200 rounded-xl p-2 space-y-1 bg-zinc-50/50">
                    {allFeeTypes.map(ft => (
                      <label key={ft._id} className="flex items-center gap-2 text-xs text-zinc-800 px-1.5 py-1 rounded hover:bg-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editForm.feeTypeIds.includes(ft._id)}
                          onChange={() => toggleFeeTypeSelection(setEditForm, ft._id)}
                          className="rounded border-zinc-300 text-[#084A86]"
                        />
                        <span className="truncate font-medium">{ft.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingGroup(null)} className="rounded-xl text-xs h-9">Cancel</Button>
                <Button type="submit" disabled={submitting} className="bg-[#084A86] hover:bg-[#063968] text-white text-xs font-bold h-9 rounded-xl px-5">
                  {submitting ? 'Updating...' : 'Update Group'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
