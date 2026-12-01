'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronRight, Search, Plus, Pencil, Trash2,
  Building2, CheckCircle2, X, Loader2, AlertCircle, RefreshCw, AlertTriangle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import api from '@/services/api';
import { extractHrArray, normalizeHrCode } from '@/lib/hrUtils';

const EMPTY_FORM = { name: '', code: '', description: '' };

export default function DepartmentPage() {
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editId, setEditId] = useState(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteDept, setConfirmDeleteDept] = useState(null);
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

  const fetchDepartments = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/department');
      if (res?.success === false) {
        throw new Error(res.message || 'Failed to load departments.');
      }
      setDepartments(extractHrArray(res));
    } catch (err) {
      showError(err?.response?.data?.message || err?.message || 'Failed to load departments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDepartments();
    const handleFocus = () => fetchDepartments({ silent: true });
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [fetchDepartments]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const cleanCode = normalizeHrCode(form.code);
    if (!cleanName) return showError('Department Name is required.');
    if (!cleanCode) return showError('Department Code is required (e.g. EXEC, CS, FIN).');

    setSaving(true);
    try {
      const payload = {
        name: cleanName,
        code: cleanCode,
        description: (form.description || '').trim()
      };

      if (editId) {
        const res = await api.put(`/department/${editId}`, payload);
        if (res?.success === false) {
          throw new Error(res.message || 'Failed to update department.');
        }
        showSuccess('Department updated successfully (live synced across designations & staff).');
      } else {
        const res = await api.post('/department', payload);
        if (res?.success === false) {
          throw new Error(res.message || 'Failed to add department.');
        }
        showSuccess('Department added successfully.');
      }

      setForm(EMPTY_FORM);
      setEditId(null);
      await fetchDepartments({ silent: true });
    } catch (err) {
      showError(err?.response?.data?.message || err?.message || 'Failed to save department. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (dept) => {
    const dId = String(dept._id || dept.id);
    setEditId(dId);
    setForm({
      name: dept.name || '',
      code: normalizeHrCode(dept.code || ''),
      description: dept.description || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteDept) return;
    const id = String(confirmDeleteDept._id || confirmDeleteDept.id);
    setDeleting(true);
    try {
      const res = await api.delete(`/department/${id}`);
      if (res?.success === false) {
        throw new Error(res.message || 'Failed to delete department.');
      }
      if (editId === id) {
        setEditId(null);
        setForm(EMPTY_FORM);
      }
      setConfirmDeleteDept(null);
      showSuccess('Department deleted successfully.');
      await fetchDepartments({ silent: true });
    } catch (err) {
      showError(err?.response?.data?.message || err?.message || 'Failed to delete department.');
      setConfirmDeleteDept(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleCancel = () => {
    setEditId(null);
    setForm(EMPTY_FORM);
    setError('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(d =>
      d.name?.toLowerCase().includes(q) ||
      d.code?.toLowerCase().includes(q) ||
      d.description?.toLowerCase().includes(q)
    );
  }, [departments, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950">Department Management</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Add, edit, and manage school departments & codes</p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fetchDepartments()}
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
            <span className="text-zinc-950 font-semibold">Department</span>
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
                  <Building2 className="h-4 w-4 text-white" />
                </div>
                <h2 className="font-semibold text-zinc-900">{editId ? 'Edit Department' : 'Add Department'}</h2>
              </div>
              {editId && (
                <button type="button" onClick={handleCancel} className="text-zinc-400 hover:text-zinc-600 transition-colors">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-zinc-700 uppercase tracking-wide">
                  Department Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Executive, Computer Science, Finance"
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
                  placeholder="e.g. EXEC, CS, FIN, ADMIN"
                  maxLength={16}
                  className="border-zinc-300 font-mono uppercase focus-visible:ring-[#084A86] focus-visible:border-[#084A86]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-zinc-700 uppercase tracking-wide">Description</Label>
                <textarea
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  placeholder="Brief description of this department..."
                  rows={4}
                  className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#084A86] focus:border-[#084A86] resize-none"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <Button
                  type="submit"
                  disabled={saving}
                  className="flex-1 bg-[#084A86] hover:bg-[#073b6b] text-white gap-2"
                >
                  {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving...</> : <><Plus className="h-4 w-4" /> {editId ? 'Update Department' : 'Add Department'}</>}
                </Button>
                {editId && (
                  <Button type="button" variant="outline" onClick={handleCancel} className="border-zinc-300 text-zinc-600">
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
                <h2 className="font-semibold text-zinc-900">Departments</h2>
                <p className="text-xs text-zinc-500 mt-0.5">{filtered.length} department{filtered.length !== 1 ? 's' : ''} found</p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <Input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search name or code..."
                  className="pl-9 border-zinc-300 focus-visible:ring-[#084A86] text-sm"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              {loading ? (
                <div className="flex items-center justify-center py-16 gap-2 text-zinc-400">
                  <Loader2 className="h-5 w-5 animate-spin" /> Loading live departments...
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="bg-zinc-50 border-b border-zinc-100">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 uppercase w-10">#</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Department Name</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Code</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Description</th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-zinc-500 uppercase w-24">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-12 text-zinc-400 text-sm">
                          <Building2 className="h-8 w-8 mx-auto mb-2 text-zinc-300" />
                          No departments found.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((dept, idx) => {
                        const dId = String(dept._id || dept.id);
                        return (
                          <tr key={dId} className={`hover:bg-zinc-50/70 transition-colors ${editId === dId ? 'bg-blue-50/50' : ''}`}>
                            <td className="px-4 py-3.5 text-zinc-400 text-xs">{idx + 1}</td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                <div className="h-7 w-7 rounded-md bg-[#084A86]/10 flex items-center justify-center flex-shrink-0">
                                  <Building2 className="h-3.5 w-3.5 text-[#084A86]" />
                                </div>
                                <span className="font-semibold text-zinc-900">{dept.name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              {dept.code ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded font-mono text-xs font-bold bg-zinc-100 text-zinc-800 border border-zinc-200 uppercase">
                                  {dept.code}
                                </span>
                              ) : (
                                <span className="text-zinc-300 text-xs italic">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-zinc-500 text-xs max-w-[240px] truncate" title={dept.description}>
                              {dept.description || <span className="text-zinc-300 italic">No description</span>}
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEdit(dept)}
                                  className="p-1.5 rounded-md text-zinc-400 hover:text-[#084A86] hover:bg-blue-50 transition-colors cursor-pointer"
                                  title="Edit Department"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDept(dept)}
                                  className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                  title="Delete Department"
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
      {confirmDeleteDept && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-zinc-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="h-10 w-10 rounded-full bg-rose-50 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-950">Delete Department?</h3>
                <p className="text-xs text-zinc-500">This removes the department from live records.</p>
              </div>
            </div>
            <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 text-xs space-y-1">
              <p className="font-bold text-zinc-900">{confirmDeleteDept.name}</p>
              {confirmDeleteDept.code && (
                <p className="font-mono text-zinc-600">Code: {confirmDeleteDept.code}</p>
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmDeleteDept(null)}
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
