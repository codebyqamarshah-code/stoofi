'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Users,
  Search,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  CheckCircle2,
  XCircle,
  Loader2,
  KeyRound,
  Clock,
  ShieldAlert,
  ShieldX,
  RefreshCw,
  Check,
  X,
  ChevronRight,
  Lock
} from 'lucide-react';
import api from '@/services/api';
import { useAuth } from '@/hooks/useAuth';

const AVATAR_COLORS = [
  'bg-[#084A86]',
  'bg-emerald-600',
  'bg-purple-600',
  'bg-amber-600',
  'bg-rose-600',
  'bg-cyan-600'
];

const getAvatarColor = (name = '') => {
  const code = name ? name.charCodeAt(0) : 0;
  return AVATAR_COLORS[code % AVATAR_COLORS.length];
};

const formatSignupTime = (iso) => {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-PK', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch (_) {
    return '—';
  }
};

export default function LoginPermissionPage() {
  const { user: currentUser } = useAuth();
  const [members, setMembers] = useState([]);
  const [counts, setCounts] = useState({ total: 0, pending: 0, active: 0, inactive: 0, rejected: 0 });
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState('');
  const [accessErrorStatus, setAccessErrorStatus] = useState(null);
  const [activeTab, setActiveTab] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const [processingId, setProcessingId] = useState(null);
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [toast, setToast] = useState(null);
  const [rejectModalTarget, setRejectModalTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const fetchMembers = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setAccessError('');
    setAccessErrorStatus(null);
    try {
      const res = await api.get('/role/login-permission');
      const list = Array.isArray(res?.data) ? res.data : [];
      setMembers(list);
      setCounts(
        res?.counts || {
          total: list.length,
          pending: list.filter((m) => m.approvalStatus === 'pending').length,
          active: list.filter((m) => m.loginEnabled && m.approvalStatus === 'approved').length,
          inactive: list.filter((m) => !m.loginEnabled && m.approvalStatus === 'approved').length,
          rejected: list.filter((m) => m.approvalStatus === 'rejected').length
        }
      );
      return list;
    } catch (err) {
      const status = err?.response?.status ?? 0;
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Failed to load login permissions.';
      setAccessErrorStatus(status);
      setAccessError(msg);
      return [];
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let initialTab = null;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      initialTab = params.get('tab');
      if (initialTab && ['all', 'pending', 'staff', 'student', 'revoked'].includes(initialTab)) {
        setActiveTab(initialTab);
      }
    }

    fetchMembers().then((list) => {
      if (!initialTab && list.some((m) => m.approvalStatus === 'pending')) {
        setActiveTab('pending');
      }
    });
  }, [fetchMembers]);

  const roleOptions = useMemo(() => {
    const unique = new Set(members.map((m) => m.role).filter(Boolean));
    return ['all', ...Array.from(unique)];
  }, [members]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (activeTab === 'pending' && m.approvalStatus !== 'pending') return false;
      if (activeTab === 'staff' && m.type !== 'staff') return false;
      if (activeTab === 'student' && m.type !== 'student') return false;
      if (activeTab === 'revoked' && (m.loginEnabled || m.approvalStatus === 'pending')) return false;

      if (roleFilter !== 'all' && m.role !== roleFilter) return false;

      if (q) {
        const hay = `${m.name || ''} ${m.email || ''} ${m.phone || ''} ${m.secondaryId || ''} ${m.role || ''} ${m.department || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [members, activeTab, roleFilter, search]);

  const toggleSelect = (id) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    const selectableIds = filtered.filter((m) => !m.isProtected).map((m) => m._id);
    const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.includes(id));
    setSelected(allSelected ? [] : selectableIds);
  };

  const handlePermissionAction = async (member, action, reasonText = '') => {
    if (!member?._id) return;
    setProcessingId(member._id);
    try {
      const payload = {
        id: member._id,
        action,
        loginEnabled: action === 'toggle' ? !member.loginEnabled : undefined,
        rejectionReason: reasonText
      };
      const res = await api.put('/role/login-permission', payload);
      showToast('success', res?.message || 'Permission updated successfully.');
      await fetchMembers({ silent: true });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
      }
      setSelected((prev) => prev.filter((id) => id !== member._id));
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Could not update permission.');
    } finally {
      setProcessingId(null);
      setRejectModalTarget(null);
      setRejectionReason('');
    }
  };

  const handleBulkAction = async (action) => {
    if (selected.length === 0) return;
    setBulkProcessing(true);
    try {
      const res = await api.put('/role/login-permission', {
        ids: selected,
        action
      });
      showToast('success', res?.message || 'Updated selected accounts.');
      setSelected([]);
      await fetchMembers({ silent: true });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
      }
    } catch (err) {
      showToast('error', err?.response?.data?.message || 'Bulk update failed.');
    } finally {
      setBulkProcessing(false);
    }
  };

  const toggleLogin = (member) => handlePermissionAction(member, 'toggle');

  const renderStatusBadge = (m) => {
    if (m.approvalStatus === 'pending') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60">
          <Clock className="h-3.5 w-3.5" /> Pending Approval
        </span>
      );
    }
    if (m.approvalStatus === 'rejected') {
      return (
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60"
          title={m.rejectionReason || 'Declined by Super Admin'}
        >
          <ShieldX className="h-3.5 w-3.5" /> Declined
        </span>
      );
    }
    if (m.loginEnabled) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
          <CheckCircle2 className="h-3.5 w-3.5" /> Active
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 font-semibold">
        <XCircle className="h-3.5 w-3.5" /> Disabled
      </span>
    );
  };

  const renderRoleBadge = (role) => {
    const cls =
      role === 'Super Admin'
        ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300'
        : role === 'Admin'
        ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
        : role === 'Teacher'
        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
        : role === 'Student'
        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
        : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300';
    return <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${cls}`}>{role}</span>;
  };

  const renderActionControl = (m) => {
    if (processingId === m._id) {
      return <Loader2 className="h-5 w-5 animate-spin text-[#084A86] mx-auto" />;
    }

    if (m.isProtected) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500">
          <Lock className="h-3.5 w-3.5" /> Protected
        </span>
      );
    }

    if (m.approvalStatus === 'pending') {
      return (
        <div className="flex items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={() => handlePermissionAction(m, 'approve')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs"
            title="Approve & Grant Login Access"
          >
            <Check className="h-3.5 w-3.5" /> Approve
          </button>
          <button
            type="button"
            onClick={() => {
              setRejectModalTarget(m);
              setRejectionReason('');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300 text-xs font-semibold transition-colors cursor-pointer"
            title="Reject Signup Request"
          >
            <X className="h-3.5 w-3.5" /> Reject
          </button>
        </div>
      );
    }

    if (m.approvalStatus === 'rejected') {
      return (
        <button
          type="button"
          onClick={() => handlePermissionAction(m, 'approve')}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#084A86] hover:bg-[#063a6b] text-white text-xs font-semibold transition-colors cursor-pointer"
          title="Re-approve & Grant Login Access"
        >
          <Check className="h-3.5 w-3.5" /> Grant Access
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => toggleLogin(m)}
        className="transition-transform active:scale-90 cursor-pointer"
        title={m.loginEnabled ? 'Revoke Login Access' : 'Grant Login Access'}
      >
        {m.loginEnabled ? (
          <ToggleRight className="h-8 w-8 text-emerald-600 hover:text-emerald-700 mx-auto" />
        ) : (
          <ToggleLeft className="h-8 w-8 text-zinc-400 hover:text-zinc-500 mx-auto" />
        )}
      </button>
    );
  };

  if (!loading && accessError && members.length === 0) {
    const isAuthError = accessErrorStatus === 401 || accessErrorStatus === 403;
    return (
      <div className="max-w-2xl mx-auto mt-10 bg-white dark:bg-zinc-900 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-8 text-center shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
          {isAuthError ? 'Super Admin Access Required' : 'Unable to Load Login Permissions'}
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-2">
          {accessError ||
            (isAuthError
              ? 'Only the Super Admin can review signup approvals and manage portal login permissions.'
              : 'A server or connection error occurred while loading login permissions.')}
        </p>
        {isAuthError && (
          <p className="text-xs text-zinc-400 mt-1">
            Current role: {currentUser?.role || 'Unknown'}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
          {!isAuthError && (
            <button
              type="button"
              onClick={() => fetchMembers()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try Again
            </button>
          )}
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#084A86] text-white text-xs font-semibold hover:bg-[#063a6b] transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 dark:text-zinc-100 flex items-center gap-2.5">
            <KeyRound className="h-6 w-6 text-[#084A86]" />
            Login Permission Access
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Review new signup requests and control who can log in to the campus portal
          </p>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-3">
          <div className="flex items-center text-xs sm:text-sm text-zinc-400 font-medium">
            <Link href="/dashboard" className="hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors">
              Dashboard
            </Link>
            <ChevronRight className="w-4 h-4 mx-1" />
            <Link href="/dashboard/roles" className="hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors">
              Roles
            </Link>
            <ChevronRight className="w-4 h-4 mx-1" />
            <span className="text-zinc-950 dark:text-zinc-100 font-bold">Login Permission</span>
          </div>
          <button
            type="button"
            onClick={() => fetchMembers()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Inline Toast */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs font-semibold animate-in fade-in duration-200 ${
            toast.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'error' ? (
              <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Pending Signup Approval Alert Banner */}
      {counts.pending > 0 && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                {counts.pending} New Signup Request{counts.pending > 1 ? 's' : ''} Pending Super Admin Approval
              </h3>
              <p className="text-xs text-amber-800/90 dark:text-amber-200/80 mt-0.5">
                Newly registered users are blocked from logging in until you approve and grant them login access here.
              </p>
            </div>
          </div>
          {activeTab !== 'pending' && (
            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              Review Pending ({counts.pending})
            </button>
          )}
        </div>
      )}

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">Pending Approvals</p>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{counts.pending}</p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">Login Active</p>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{counts.active}</p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">Disabled / Declined</p>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">
            {counts.inactive + counts.rejected}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">Total Directory</p>
          <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">{counts.total}</p>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xs overflow-hidden">
        {/* Tabs & Controls */}
        <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `All Users (${counts.total})` },
              { id: 'pending', label: `Pending Approval (${counts.pending})`, highlight: counts.pending > 0 },
              { id: 'staff', label: 'Staff & Admin' },
              { id: 'student', label: 'Students' },
              { id: 'revoked', label: `Blocked / Declined (${counts.inactive + counts.rejected})` }
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setSelected([]);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[#084A86] text-white shadow-xs'
                      : tab.highlight
                      ? 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
            <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email, role, phone, or ID..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#084A86]"
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-[#084A86]"
              >
                {roleOptions.map((r) => (
                  <option key={r} value={r}>
                    {r === 'all' ? 'All Roles' : r}
                  </option>
                ))}
              </select>
            </div>

            {selected.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-zinc-500">
                  {selected.length} selected
                </span>
                <button
                  type="button"
                  disabled={bulkProcessing}
                  onClick={() => handleBulkAction('bulk_approve')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Approve / Grant Login
                </button>
                <button
                  type="button"
                  disabled={bulkProcessing}
                  onClick={() => handleBulkAction('bulk_disable')}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Revoke Login
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Loading State */}
        {loading ? (
          <div className="p-14 text-center text-zinc-500">
            <Loader2 className="h-7 w-7 animate-spin text-[#084A86] mx-auto mb-2" />
            <p className="text-xs font-semibold">Loading login access directory...</p>
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-zinc-100 dark:divide-zinc-800">
              {filtered.length === 0 ? (
                <div className="p-10 text-center text-zinc-400">
                  <Users className="h-8 w-8 mx-auto mb-2 text-zinc-300 dark:text-zinc-600" />
                  <p className="text-sm">No members match the selected criteria</p>
                </div>
              ) : (
                filtered.map((m) => (
                  <div key={m._id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full flex-shrink-0 overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 relative">
                          {m.photo ? (
                            <img
                              src={m.photo}
                              alt={m.name}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                const fallback = e.currentTarget.parentElement?.querySelector('.avatar-fallback');
                                if (fallback) fallback.classList.remove('hidden');
                              }}
                            />
                          ) : null}
                          <div
                            className={`avatar-fallback ${m.photo ? 'hidden' : 'flex'} w-full h-full ${getAvatarColor(m.name)} items-center justify-center text-white text-xs font-bold`}
                          >
                            {m.name?.slice(0, 2).toUpperCase() || 'US'}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm truncate">{m.name}</p>
                          <p className="text-xs text-zinc-500 truncate">{m.email || m.secondaryId || '—'}</p>
                        </div>
                      </div>
                      {renderRoleBadge(m.role)}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                      <span className="truncate">{m.department || '—'}</span>
                      <span>Joined {formatSignupTime(m.createdAt)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                      <div>{renderStatusBadge(m)}</div>
                      <div>{renderActionControl(m)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-zinc-50/80 dark:bg-zinc-950/60 border-b border-zinc-100 dark:border-zinc-800 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    <th className="px-4 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={
                          filtered.filter((m) => !m.isProtected).length > 0 &&
                          filtered.filter((m) => !m.isProtected).every((m) => selected.includes(m._id))
                        }
                        onChange={toggleSelectAll}
                        className="rounded border-zinc-300 text-[#084A86] focus:ring-[#084A86] cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Department / Class</th>
                    <th className="px-4 py-3 text-center">Access Status</th>
                    <th className="px-4 py-3 text-center">Login Permission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-zinc-400">
                        <Users className="h-8 w-8 mx-auto mb-2 text-zinc-300 dark:text-zinc-600" />
                        No members match the selected criteria
                      </td>
                    </tr>
                  ) : (
                    filtered.map((m) => (
                      <tr
                        key={m._id}
                        className={`hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors ${
                          selected.includes(m._id)
                            ? 'bg-blue-50/50 dark:bg-blue-950/20'
                            : m.approvalStatus === 'pending'
                            ? 'bg-amber-50/30 dark:bg-amber-950/10'
                            : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            disabled={m.isProtected}
                            checked={selected.includes(m._id)}
                            onChange={() => toggleSelect(m._id)}
                            className="rounded border-zinc-300 text-[#084A86] focus:ring-[#084A86] cursor-pointer disabled:opacity-40"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full flex-shrink-0 overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 relative">
                              {m.photo ? (
                                <img
                                  src={m.photo}
                                  alt={m.name}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    const fallback = e.currentTarget.parentElement?.querySelector('.avatar-fallback');
                                    if (fallback) fallback.classList.remove('hidden');
                                  }}
                                />
                              ) : null}
                              <div
                                className={`avatar-fallback ${m.photo ? 'hidden' : 'flex'} w-full h-full ${getAvatarColor(m.name)} items-center justify-center text-white text-xs font-bold`}
                              >
                                {m.name?.slice(0, 2).toUpperCase() || 'US'}
                              </div>
                            </div>
                            <div>
                              <p className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm leading-tight">
                                {m.name}
                              </p>
                              <p className="text-xs text-zinc-500 mt-0.5">
                                {m.email || m.secondaryId || '—'}
                                {m.phone ? ` · ${m.phone}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">{renderRoleBadge(m.role)}</td>
                        <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400 text-sm">
                          <div>{m.department || '—'}</div>
                          <div className="text-[11px] text-zinc-400">
                            Joined {formatSignupTime(m.createdAt)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">{renderStatusBadge(m)}</td>
                        <td className="px-4 py-3 text-center">{renderActionControl(m)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="px-4 py-3 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 text-xs text-zinc-500 flex items-center justify-between">
          <span>
            Showing {filtered.length} of {members.length} total accounts
          </span>
          <span className="font-semibold">Filter: {activeTab.toUpperCase()}</span>
        </div>
      </div>

      {/* Reject Reason Modal */}
      {rejectModalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                    Decline Signup Request
                  </h3>
                  <p className="text-xs text-zinc-500">
                    {rejectModalTarget.name} ({rejectModalTarget.role})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalTarget(null)}
                className="text-zinc-400 hover:text-zinc-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Reason (optional)
              </label>
              <textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g., Unverified email/CNIC details or incorrect role selection"
                className="w-full px-3 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectModalTarget(null)}
                className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processingId === rejectModalTarget._id}
                onClick={() =>
                  handlePermissionAction(
                    rejectModalTarget,
                    'reject',
                    rejectionReason
                  )
                }
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {processingId === rejectModalTarget._id ? 'Declining...' : 'Decline Access'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
