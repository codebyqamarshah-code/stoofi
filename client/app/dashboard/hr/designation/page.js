'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronRight, Search, Plus, Pencil, Trash2,
  Briefcase, CheckCircle2, X, Loader2, AlertCircle, RefreshCw, AlertTriangle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import api from '@/services/api';
import { extractHrArray, normalizeHrCode, findHrEntityMatch } from '@/lib/hrUtils';

const EMPTY_FORM = { name: '', code: '', departmentId: '', description: '' };

export default function DesignationPage() {
  const [designations, setDesignations] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editId, setEditId] = useState(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(null);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const showSuccess = (msg) => {
    setError('');
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 3500);
  };

  const showError = (msg) => {
    setSuccess('');
    setError(msg);
    setTimeout(() => setError(''), 5000);
  };

  const fetchAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [deptRes, desigRes] = await Promise.allSettled([
        api.get('/department'),
        api.get('/designation'),
      ]);

      if (deptRes.status === 'fulfilled') {
        const list = extractHrArray(deptRes.value);
        setDepartments(list);
      }
      if (desigRes.status === 'fulfilled') {
        const list = extractHrArray(desigRes.value);
        setDesignations(list);
      } else if (desigRes.status === 'rejected') {
        showError(desigRes.reason?.message || 'Failed to load designations.');
      }
    } catch (err) {
      showError(err?.message || 'Failed to load designation data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const handleFocus = () => fetchAll({ silent: true });
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [fetchAll]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const cleanCode = normalizeHrCode(form.code);
    if (!cleanName) return showError('Designation Name is required.');
    if (!cleanCode) return showError('Designation Code is required (e.g. CHR, LEC, HOD).');

    setSaving(true);
    try {
      const selectedDept = findHrEntityMatch(departments, form.departmentId, '');
      const payload = {
        name: cleanName,
        code: cleanCode,
        departmentId: selectedDept ? String(selectedDept._id || selectedDept.id) : (form.departmentId || ''),
        department: selectedDept ? selectedDept.name : '',
        description: (form.description || '').trim()
      };

      if (editId) {
        const res = await api.put(`/designation/${editId}`, payload);
        if (res?.success === false) {
          throw new Error(res.message || 'Failed to update designation.');
        }
        showSuccess('Designation updated successfully (live synced across staff).');
      } else {
        const res = await api.post('/designation', payload);
        if (res?.success === false) {
          throw new Error(res.message || 'Failed to add designation.');
        }
        showSuccess('Designation added successfully.');
      }

      setForm(EMPTY_FORM);
      setEditId(null);
      await fetchAll({ silent: true });
    } catch (err) {
      showError(err?.response?.data?.message || err?.message || 'Failed to save designation. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (item) => {
    const itId = String(item._id || item.id);
    const matchedDept = findHrEntityMatch(departments, item.departmentId, item.department);
    setEditId(itId);
    setForm({
      name: item.name || '',
      code: normalizeHrCode(item.code || ''),
      departmentId: matchedDept ? String(matchedDept._id || matchedDept.id) : String(item.departmentId || ''),
      description: item.description || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteItem) return;
    const id = String(confirmDeleteItem._id || confirmDeleteItem.id);
    setDeleting(true);
    try {
      const res = await api.delete(`/designation/${id}`);
      if (res?.success === false) {
        throw new Error(res.message || 'Failed to delete designation.');
      }
      if (editId === id) {
        setEditId(null);
        setForm(EMPTY_FORM);
      }
      setConfirmDeleteItem(null);
      showSuccess('Designation deleted successfully.');
      await fetchAll({ silent: true });
    } catch (err) {
      showError(err?.response?.data?.message || err?.message || 'Failed to delete designation.');
      setConfirmDeleteItem(null);
    } finally {
      setDeleting(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return designations;
    return designations.filter(d => {
      const deptMatch = findHrEntityMatch(departments, d.departmentId, d.department);
      const deptName = (deptMatch?.name || d.department || '').toLowerCase();
      return (
        d.name?.toLowerCase().includes(q) ||
        d.code?.toLowerCase().includes(q) ||
        deptName.includes(q) ||
        d.description?.toLowerCase().includes(q)
      );
    });
  }, [designations, departments, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950">Designation Management</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Manage staff designations, codes, and department links</p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fetchAll()}
            disabled={loading}
            className="text-xs gap-1.5 border-zinc-300 text-zinc-700 hover:text-[#084A86]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Live
          </Button>
          <div className="flex items-center text-sm text-zinc-400">
            <Link href="/dashboard" className="hover:text-zinc-600 transition-colors">Dashboard</Link>
            <ChevronRight className="h-4 w-4 mx-1" />
            <Link href="/dashboard/hr" className="hover:text-zinc-600 transition-colors">HR</Link>
            <ChevronRight className="h-4 w-4 mx-1" />
            <span className="text-zinc-950 font-semibold">Designation</span>
          </div>
        </div>
      </div>

      {/* Alerts */}
      {success && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-lg text-sm font-medium">
          <CheckCircle2 className="h-4 w-4 flex-shrink-0" /> {success}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm font-medium">
          <AlertCircle className="h-4 w-4 flex-shrink-0" /> {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Form */}
        <div className="lg:col-span-4">
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden sticky top-4">
            <div className="px-5 py-4 border-b border-zinc-100 bg-zinc-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-[#084A86] rounded-md">
                  <Briefcase className="h-4 w-4 text-white" />
                </div>
                <h2 className="font-semibold text-zinc-900">{editId ? 'Edit Designation' : 'Add Designation'}</h2>
              </div>
              {editId && (
                <button
                  type="button"
                  onClick={() => { setEditId(null); setForm(EMPTY_FORM); }}
                  className="text-zinc-400 hover:text-zinc-600 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-zinc-700 uppercase tracking-wide">
                  Designation Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Chairman, Lecturer, Principal"
                  className="border-zinc-300 focus-visible:ring-[#084A86] focus-visible:border-[#084A86]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-zinc-700 uppercase tracking-wide">
                  Code <span className="text-red-500">*</span>
                </Label>
                <Input
                  value={form.code}
                  onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  placeholder="e.g. CHR, LEC, HOD, PRN"
                  maxLength={16}
                  className="border-zinc-300 font-mono uppercase focus-visible:ring-[#084A86] focus-visible:border-[#084A86]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-zinc-700 uppercase tracking-wide">Department</Label>
                  <Link href="/dashboard/hr/department" className="text-[11px] font-semibold text-[#084A86] hover:underline">
                    Manage Departments
                  </Link>
                </div>
                <select
                  value={form.departmentId}
                  onChange={e => setForm({ ...form, departmentId: e.target.value })}
                  className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#084A86] focus:border-[#084A86]"
                >
                  <option value="">-- Select Department --</option>
                  {departments.map(d => {
                    const dId = String(d._id || d.id || '');
                    return (
                      <option key={dId} value={dId}>
                        {d.code ? `${d.name} (${d.code})` : d.name}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-zinc-700 uppercase tracking-wide">Description</Label>
                <textarea
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  placeholder="Brief description of this designation..."
                  rows={3}
                  className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#084A86] focus:border-[#084A86] resize-none"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <Button
                  type="submit"
                  disabled={saving}
                  className="flex-1 bg-[#084A86] hover:bg-[#073b6b] text-white gap-2"
                >
                  {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving...</> : <><Plus className="h-4 w-4" /> {editId ? 'Update Designation' : 'Add Designation'}</>}
                </Button>
                {editId && (
                  <Button type="button" variant="outline" onClick={() => { setEditId(null); setForm(EMPTY_FORM); }} className="border-zinc-300 text-zinc-600">
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* Right: Table */}
        <div className="lg:col-span-8">
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-semibold text-zinc-900">Designations</h2>
                <p className="text-xs text-zinc-500 mt-0.5">{filtered.length} designation{filtered.length !== 1 ? 's' : ''} found</p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <Input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search name, code, department..."
                  className="pl-9 border-zinc-300 focus-visible:ring-[#084A86] text-sm"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              {loading ? (
                <div className="flex items-center justify-center py-16 gap-2 text-zinc-400">
                  <Loader2 className="h-5 w-5 animate-spin" /> Loading live designations...
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="bg-zinc-50 border-b border-zinc-100">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 uppercase w-10">#</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Designation Name</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Code</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Department</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Description</th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-zinc-500 uppercase w-24">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center py-12 text-zinc-400 text-sm">
                          <Briefcase className="h-8 w-8 mx-auto mb-2 text-zinc-300" />
                          No designations found.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((item, idx) => {
                        const itId = String(item._id || item.id);
                        const resolvedDept = findHrEntityMatch(departments, item.departmentId, item.department);
                        const deptName = resolvedDept?.name || item.department || '';
                        const deptCode = normalizeHrCode(resolvedDept?.code || item.departmentCode || '');

                        return (
                          <tr key={itId} className={`hover:bg-zinc-50/70 transition-colors ${editId === itId ? 'bg-blue-50/50' : ''}`}>
                            <td className="px-4 py-3.5 text-zinc-400 text-xs">{idx + 1}</td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                <div className="h-7 w-7 rounded-md bg-[#084A86]/10 flex items-center justify-center flex-shrink-0">
                                  <Briefcase className="h-3.5 w-3.5 text-[#084A86]" />
                                </div>
                                <span className="font-semibold text-zinc-900">{item.name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              {item.code ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded font-mono text-xs font-bold bg-zinc-100 text-zinc-800 border border-zinc-200 uppercase">
                                  {item.code}
                                </span>
                              ) : (
                                <span className="text-zinc-300 text-xs italic">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              {deptName ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-[#084A86] border border-blue-100">
                                  {deptName}{deptCode ? ` (${deptCode})` : ''}
                                </span>
                              ) : (
                                <span className="text-zinc-300 text-xs italic">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-zinc-500 text-xs max-w-[200px] truncate" title={item.description}>
                              {item.description || <span className="text-zinc-300 italic">No description</span>}
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEdit(item)}
                                  className="p-1.5 rounded-md text-zinc-400 hover:text-[#084A86] hover:bg-blue-50 transition-colors cursor-pointer"
                                  title="Edit Designation"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteItem(item)}
                                  className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                  title="Delete Designation"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {confirmDeleteItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-zinc-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="h-10 w-10 rounded-full bg-rose-50 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-950">Delete Designation?</h3>
                <p className="text-xs text-zinc-500">This removes the designation from live records.</p>
              </div>
            </div>
            <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 text-xs space-y-1">
              <p className="font-bold text-zinc-900">{confirmDeleteItem.name}</p>
              {confirmDeleteItem.code && (
                <p className="font-mono text-zinc-600">Code: {confirmDeleteItem.code}</p>
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmDeleteItem(null)}
                disabled={deleting}
                className="flex-1 text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold gap-1.5"
              >
                {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
