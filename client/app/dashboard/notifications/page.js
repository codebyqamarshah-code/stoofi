'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronRight,
  Bell,
  ShieldAlert,
  CheckCircle2,
  Trash2,
  CheckCheck,
  Search,
  RefreshCw,
  Calendar,
  UserPlus,
  ExternalLink,
  AlertCircle
} from 'lucide-react';
import api from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { isRouteAllowed } from '@/lib/routeProtection';

function formatNotifTimestamp(value) {
  if (!value) return 'Just now';
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'Just now';
    return d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return 'Just now';
  }
}

export default function NotificationsInboxPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'unread' | 'registration' | 'security' | 'system'

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get('/dashboard/live-updates');
      let apiNotifs = [];
      if (res && res.success && Array.isArray(res.data?.notifications)) {
        apiNotifs = res.data.notifications;
      }

      let deletedIds = [];
      let readIds = [];
      if (typeof window !== 'undefined') {
        try {
          deletedIds = JSON.parse(localStorage.getItem('deleted_notifs') || '[]');
          readIds = JSON.parse(localStorage.getItem('read_notifs') || '[]');
        } catch {}
      }

      const visible = apiNotifs.filter((n) => !deletedIds.includes(n._id));
      const processed = visible.map((n) => ({
        ...n,
        isRead: Boolean(n.isRead || n.read || readIds.includes(n._id))
      }));

      processed.sort((a, b) => {
        const tA = new Date(a.createdAt || 0).getTime() || 0;
        const tB = new Date(b.createdAt || 0).getTime() || 0;
        return tB - tA;
      });
      setNotifications(processed);
    } catch (err) {
      setLoadError(err?.response?.data?.message || err?.message || 'Unable to load notifications right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleUpdate = () => fetchNotifications();
    window.addEventListener('stoofi_notifications_updated', handleUpdate);
    return () => window.removeEventListener('stoofi_notifications_updated', handleUpdate);
  }, [fetchNotifications]);

  const handleToggleRead = (id) => {
    if (!id) return;
    setNotifications((prev) =>
      prev.map((n) => {
        if (n._id !== id) return n;
        const nextState = !n.isRead;
        if (typeof window !== 'undefined') {
          try {
            let readIds = JSON.parse(localStorage.getItem('read_notifs') || '[]');
            readIds = nextState
              ? [...new Set([...readIds, id])]
              : readIds.filter((item) => item !== id);
            localStorage.setItem('read_notifs', JSON.stringify(readIds));
            window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
          } catch {}
        }
        return { ...n, isRead: nextState, read: nextState };
      })
    );
  };

  const handleDeleteNotification = (id) => {
    if (!id) return;
    if (typeof window !== 'undefined') {
      try {
        const delIds = JSON.parse(localStorage.getItem('deleted_notifs') || '[]');
        delIds.push(id);
        localStorage.setItem('deleted_notifs', JSON.stringify([...new Set(delIds)]));
        window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
      } catch {}
    }
    setNotifications((prev) => prev.filter((n) => n._id !== id));
  };

  const handleMarkAllRead = () => {
    const allIds = notifications.map((n) => n._id).filter(Boolean);
    if (typeof window !== 'undefined') {
      try {
        const readIds = JSON.parse(localStorage.getItem('read_notifs') || '[]');
        localStorage.setItem('read_notifs', JSON.stringify([...new Set([...readIds, ...allIds])]));
        window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
      } catch {}
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, read: true })));
  };

  const handleClearAll = () => {
    if (!confirm('Are you sure you want to clear all notifications?')) return;
    const allIds = notifications.map((n) => n._id).filter(Boolean);
    if (typeof window !== 'undefined') {
      try {
        const delIds = JSON.parse(localStorage.getItem('deleted_notifs') || '[]');
        localStorage.setItem('deleted_notifs', JSON.stringify([...new Set([...delIds, ...allIds])]));
        window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
      } catch {}
    }
    setNotifications([]);
  };

  const getPermittedLink = (notif) => {
    const candidate = notif?.link || (notif?.type === 'Registration' ? '/dashboard/roles/login-permission?tab=pending' : '');
    if (!candidate) return '';
    if (candidate.startsWith('/dashboard/roles/login-permission') && user?.role !== 'Super Admin') {
      return '';
    }
    return isRouteAllowed(user?.role, candidate) ? candidate : '';
  };

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((notif) => {
      const title = String(notif.title || '').toLowerCase();
      const message = String(notif.message || '').toLowerCase();
      if (q && !title.includes(q) && !message.includes(q)) return false;

      const isSecurity = title.includes('security') || notif.type === 'security';
      const isRegistration = notif.type === 'Registration' || title.includes('signup') || title.includes('registered');
      if (filterType === 'unread') return !notif.isRead && !notif.read;
      if (filterType === 'registration') return isRegistration;
      if (filterType === 'security') return isSecurity;
      if (filterType === 'system') return !isSecurity && !isRegistration;
      return true;
    });
  }, [notifications, searchQuery, filterType]);

  const unreadCount = notifications.filter((n) => !n.isRead && !n.read).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#084A86]/10 text-[#084A86]">
              <Bell className="w-6 h-6" />
            </span>
            Notifications Inbox
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-1">
            View portal updates, account approval notices, and system alerts for your role.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center text-xs sm:text-sm text-zinc-500 font-medium">
            <Link href="/dashboard" className="hover:text-zinc-900 transition-colors">Dashboard</Link>
            <ChevronRight className="w-4 h-4 mx-1 text-zinc-400" />
            <span className="text-zinc-950 font-bold">Notifications</span>
          </div>
          {(user?.role === 'Super Admin' || user?.role === 'Admin') && (
            <Link
              href="/dashboard/settings/general/notification-setting"
              className="px-3 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-bold text-[#084A86] hover:bg-zinc-50 transition-colors"
            >
              Channel Settings
            </Link>
          )}
        </div>
      </div>

      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={fetchNotifications}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Action Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            placeholder="Search notifications..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#084A86]/20 focus:border-[#084A86]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-0.5 bg-zinc-100 rounded-lg text-xs font-semibold">
            {[
              { id: 'all', label: 'All' },
              { id: 'unread', label: `Unread (${unreadCount})` },
              ...(user?.role === 'Super Admin' ? [{ id: 'registration', label: 'Approvals' }] : []),
              { id: 'security', label: 'Security' },
              { id: 'system', label: 'System' }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterType(f.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  filterType === f.id
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {notifications.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={unreadCount === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg text-xs font-bold hover:bg-emerald-100 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark All Read</span>
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 border border-rose-200 text-rose-600 rounded-lg text-xs font-bold hover:bg-rose-100 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={fetchNotifications}
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 transition-colors cursor-pointer"
            title="Refresh notifications"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Notifications List */}
      <div className="space-y-2.5">
        {loading ? (
          <div className="bg-white rounded-2xl border border-zinc-200 p-10 text-center text-xs font-semibold text-zinc-500">
            Loading notifications...
          </div>
        ) : filteredNotifications.length > 0 ? (
          filteredNotifications.map((notif, idx) => {
            const titleStr = String(notif.title || '');
            const isSecurity = titleStr.toLowerCase().includes('security') || notif.type === 'security';
            const isRegistration = notif.type === 'Registration' || titleStr.toLowerCase().includes('signup');
            const isRead = notif.isRead || notif.read;
            const actionLink = getPermittedLink(notif);

            return (
              <div
                key={notif._id || notif.id || idx}
                className={`p-4 sm:p-5 rounded-2xl border transition-all duration-200 flex items-start gap-3 sm:gap-4 ${
                  isRead
                    ? 'bg-white border-zinc-200 opacity-85'
                    : isSecurity
                    ? 'bg-amber-50/40 border-amber-200 shadow-xs'
                    : 'bg-white border-zinc-300 shadow-xs'
                }`}
              >
                <div className="shrink-0 mt-0.5">
                  {isRegistration ? (
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center border border-emerald-200">
                      <UserPlus className="w-5 h-5" />
                    </div>
                  ) : isSecurity ? (
                    <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center border border-amber-200">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-sky-100 text-[#084A86] flex items-center justify-center border border-sky-200">
                      <Bell className="w-5 h-5" />
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      <h3 className={`text-sm ${isRead ? 'font-semibold text-zinc-800' : 'font-bold text-zinc-950'}`}>
                        {notif.title || 'Notification'}
                      </h3>
                      {!isRead && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#084A86] text-white uppercase tracking-wider">
                          New
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-zinc-500 font-medium">
                      <Calendar className="w-3 h-3" />
                      <span>{formatNotifTimestamp(notif.createdAt)}</span>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed break-words">
                    {notif.message}
                  </p>

                  <div className="mt-3 pt-2.5 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleToggleRead(notif._id)}
                        className="text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer"
                      >
                        {isRead ? 'Mark as Unread' : 'Mark as Read'}
                      </button>
                      {actionLink && (
                        <button
                          type="button"
                          onClick={() => router.push(actionLink)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#084A86] hover:underline cursor-pointer"
                        >
                          <span>Review</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteNotification(notif._id)}
                      className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:underline transition-colors p-1 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="bg-white rounded-2xl border border-zinc-200 p-12 text-center">
            <div className="w-16 h-16 rounded-full bg-zinc-100 text-zinc-400 mx-auto flex items-center justify-center mb-4">
              <CheckCircle2 className="w-8 h-8 text-emerald-500" />
            </div>
            <h3 className="text-base font-bold text-zinc-900 mb-1">No Notifications Found</h3>
            <p className="text-xs sm:text-sm text-zinc-500 max-w-sm mx-auto">
              {searchQuery
                ? `No notifications matched "${searchQuery}".`
                : 'You are completely caught up! New alerts and updates will appear here.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
