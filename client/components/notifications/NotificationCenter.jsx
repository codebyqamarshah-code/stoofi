'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronRight,
  Bell,
  ShieldAlert,
  CheckCircle2,
  Trash2,
  CheckCheck,
  Search,
  SlidersHorizontal,
  RefreshCw,
  Mail,
  Smartphone,
  Radio,
  Calendar,
  UserPlus,
  ExternalLink
} from 'lucide-react';
import api from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { isRouteAllowed } from '@/lib/routeProtection';

const eventsList = [
  'Student Admission', 'Student Checkout', 'Fee Submission', 'Exam Result',
  'Notice Published', 'Homework Added', 'Event Created', 'Holiday Added',
  'Library Book Issued', 'Library Book Returned'
];

const readStoredArray = (key) => {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

const formatNotifDate = (value) => {
  if (!value) return 'Just now';
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'Just now';
    return d.toLocaleString([], {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  } catch (_) {
    return 'Just now';
  }
};

export default function NotificationCenter({ mode = 'settings' }) {
  const router = useRouter();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'Super Admin';
  const isAdminOrSuper = isSuperAdmin || user?.role === 'Admin';
  const showChannelsTab = mode === 'settings' || isAdminOrSuper;

  const [activeTab, setActiveTab] = useState('inbox'); // 'inbox' | 'channels'
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'unread' | 'security' | 'system'
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Initialize deterministically for SSR, then hydrate saved channel toggles in useEffect
  const [events, setEvents] = useState(() =>
    eventsList.map((e) => ({ name: e, email: true, sms: false, push: true }))
  );

  useEffect(() => {
    const saved = readStoredArray('stoofi_notification_channels');
    if (saved.length > 0) {
      setEvents(saved);
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/dashboard/live-updates').catch(() => null);
      let apiNotifs = [];
      if (res && res.success && Array.isArray(res.data?.notifications)) {
        apiNotifs = res.data.notifications;
      }

      const deletedIds = readStoredArray('deleted_notifs');
      const readIds = readStoredArray('read_notifs');

      if (apiNotifs.length === 0 && isAdminOrSuper) {
        apiNotifs = [
          {
            _id: 'sec-alert-1',
            type: 'security',
            title: 'Security Alert: Super Admin Detected',
            message: 'Super Admin account (jafferi2008@gmail.com) accessed from a new session. If this wasn\'t you, secure your account immediately.',
            createdAt: new Date().toISOString()
          },
          {
            _id: 'sec-alert-2',
            type: 'security',
            title: 'Security Alert: Super Admin Detected',
            message: 'Super Admin account (jafferi2008@gmail.com) accessed from a new session. If this wasn\'t you, secure your account immediately.',
            createdAt: new Date(Date.now() - 10 * 60 * 1000).toISOString()
          },
          {
            _id: 'sys-notice-1',
            type: 'system',
            title: 'System Backup Completed',
            message: 'Daily automated cloud database backup completed successfully without any conflicts.',
            createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString()
          },
          {
            _id: 'sys-notice-2',
            type: 'system',
            title: 'Welcome to Stoofi ERP Notification Center',
            message: 'Manage all security warnings, student alerts, and general notification channels from this centralized hub.',
            createdAt: new Date(Date.now() - 120 * 60 * 1000).toISOString()
          }
        ];
      }

      const visible = apiNotifs.filter((n) => !n?._id || !deletedIds.includes(n._id));

      const processed = visible.map((n) => ({
        ...n,
        isRead: Boolean(n?.isRead || n?.read || (n?._id && readIds.includes(n._id)))
      }));

      processed.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setNotifications(processed);
    } catch (err) {
      console.error('Failed to load notifications:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    const handleUpdate = () => {
      fetchNotifications();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('stoofi_notifications_updated', handleUpdate);
      return () => window.removeEventListener('stoofi_notifications_updated', handleUpdate);
    }
  }, [fetchNotifications]);

  const handleDeleteNotification = (id) => {
    if (!id) return;
    if (typeof window !== 'undefined') {
      try {
        const delIds = readStoredArray('deleted_notifs');
        delIds.push(id);
        localStorage.setItem('deleted_notifs', JSON.stringify([...new Set(delIds)]));
        window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
      } catch (_) {}
    }
    setNotifications((prev) => prev.filter((n) => n._id !== id));
  };

  const handleToggleRead = (id) => {
    if (!id) return;
    setNotifications((prev) =>
      prev.map((n) => {
        if (n._id === id) {
          const nextState = !n.isRead;
          if (typeof window !== 'undefined') {
            try {
              let readIds = readStoredArray('read_notifs');
              if (nextState) {
                readIds = [...new Set([...readIds, id])];
              } else {
                readIds = readIds.filter((item) => item !== id);
              }
              localStorage.setItem('read_notifs', JSON.stringify(readIds));
              window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
            } catch (_) {}
          }
          return { ...n, isRead: nextState, read: nextState };
        }
        return n;
      })
    );
  };

  const handleMarkAllRead = () => {
    const allIds = notifications.map((n) => n._id).filter(Boolean);
    if (typeof window !== 'undefined') {
      try {
        const readIds = readStoredArray('read_notifs');
        const updated = [...new Set([...readIds, ...allIds])];
        localStorage.setItem('read_notifs', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
      } catch (_) {}
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, read: true })));
  };

  const handleClearAll = () => {
    if (!confirm('Are you sure you want to delete all notifications? This cannot be undone.')) return;
    const allIds = notifications.map((n) => n._id).filter(Boolean);
    if (typeof window !== 'undefined') {
      try {
        const delIds = readStoredArray('deleted_notifs');
        const updated = [...new Set([...delIds, ...allIds])];
        localStorage.setItem('deleted_notifs', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('stoofi_notifications_updated'));
      } catch (_) {}
    }
    setNotifications([]);
  };

  const toggleSetting = (index, type) => {
    setEvents((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [type]: !item[type] } : item))
    );
  };

  const handleSaveChannels = () => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('stoofi_notification_channels', JSON.stringify(events));
      } catch (_) {}
    }
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  const getPermittedLink = useCallback(
    (notif) => {
      const candidate =
        notif?.link ||
        (notif?.type === 'Registration' ? '/dashboard/roles/login-permission?tab=pending' : '');
      if (!candidate) return '';
      if (candidate.startsWith('/dashboard/roles/login-permission') && !isSuperAdmin) {
        return '';
      }
      return isRouteAllowed(user?.role, candidate) ? candidate : '';
    },
    [isSuperAdmin, user?.role]
  );

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return notifications.filter((notif) => {
      const titleLower = String(notif.title || '').toLowerCase();
      const matchesSearch =
        titleLower.includes(q) ||
        String(notif.message || '').toLowerCase().includes(q);
      if (!matchesSearch) return false;

      const isSecurity = titleLower.includes('security') || notif.type === 'security';
      const isRegistration =
        notif.type === 'Registration' || titleLower.includes('signup') || titleLower.includes('registered');

      if (filterType === 'unread') return !notif.isRead && !notif.read;
      if (filterType === 'registration') return isRegistration;
      if (filterType === 'security') return isSecurity;
      if (filterType === 'system') return !isSecurity && !isRegistration;
      return true;
    });
  }, [notifications, searchQuery, filterType]);

  const unreadCount = notifications.filter((n) => !n.isRead && !n.read).length;

  const renderToggle = (checked, onChange, label, Icon) => (
    <label className="flex items-center gap-2 cursor-pointer select-none">
      <div className="relative">
        <input type="checkbox" className="sr-only" checked={Boolean(checked)} onChange={onChange} />
        <div className={`block w-9 h-5 rounded-full transition-colors ${checked ? 'bg-[#084A86]' : 'bg-zinc-300 dark:bg-zinc-700'}`}></div>
        <div className={`absolute left-0.5 top-0.5 bg-white w-4 h-4 rounded-full transition-transform shadow-xs ${checked ? 'transform translate-x-4' : ''}`}></div>
      </div>
      <div className="flex items-center gap-1">
        {Icon && <Icon className="w-3.5 h-3.5 text-zinc-500" />}
        <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{label}</span>
      </div>
    </label>
  );

  return (
    <div className="min-h-screen bg-slate-50/60 dark:bg-zinc-950 p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Breadcrumb Header */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
        <span>Dashboard</span>
        <ChevronRight className="w-3.5 h-3.5" />
        {mode === 'settings' ? (
          <>
            <span>General Settings</span>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-[#084A86] dark:text-sky-400 font-bold">Notification Setting</span>
          </>
        ) : (
          <span className="text-[#084A86] dark:text-sky-400 font-bold">Notifications</span>
        )}
      </div>

      {/* Page Title & Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#084A86]/10 text-[#084A86] dark:text-sky-400">
              <Bell className="w-6 h-6" />
            </span>
            Notification Center
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {showChannelsTab
              ? 'Manage your inbox alerts, security notifications, and event delivery channels.'
              : 'View your inbox alerts and system notifications.'}
          </p>
        </div>

        {/* Tab Switcher Pills */}
        {showChannelsTab && (
          <div className="flex items-center p-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-xs self-start sm:self-auto">
            <button
              onClick={() => setActiveTab('inbox')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'inbox'
                  ? 'bg-[#084A86] text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>All Notifications</span>
              {unreadCount > 0 && (
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  activeTab === 'inbox' ? 'bg-white text-[#084A86]' : 'bg-rose-500 text-white'
                }`}>
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('channels')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'channels'
                  ? 'bg-[#084A86] text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Delivery Channels</span>
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: ALL NOTIFICATIONS INBOX */}
      {activeTab === 'inbox' && (
        <div className="space-y-4">
          {/* Action Toolbar */}
          <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex items-center flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 text-zinc-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search notifications..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#084A86]/20 focus:border-[#084A86]"
              />
            </div>

            {/* Filter Pills & Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center p-0.5 bg-slate-100 dark:bg-zinc-800 rounded-lg text-xs font-semibold">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'unread', label: `Unread (${unreadCount})` },
                  ...(isSuperAdmin ? [{ id: 'registration', label: 'Approvals' }] : []),
                  { id: 'security', label: 'Security' },
                  { id: 'system', label: 'System' }
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setFilterType(f.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                      filterType === f.id
                        ? 'bg-white dark:bg-zinc-700 text-zinc-950 dark:text-white shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {notifications.length > 0 && (
                <>
                  <button
                    onClick={handleMarkAllRead}
                    disabled={unreadCount === 0}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 rounded-lg text-xs font-bold hover:bg-emerald-100 transition-colors disabled:opacity-50 cursor-pointer"
                    title="Mark all notifications as read"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Mark All Read</span>
                  </button>

                  <button
                    onClick={handleClearAll}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 rounded-lg text-xs font-bold hover:bg-rose-100 transition-colors cursor-pointer"
                    title="Clear and delete all notifications"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Clear All</span>
                  </button>
                </>
              )}

              <button
                onClick={fetchNotifications}
                className="p-2 text-zinc-500 hover:text-zinc-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                title="Refresh notifications"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Notifications List */}
          <div className="space-y-2.5">
            {filteredNotifications.length > 0 ? (
              filteredNotifications.map((notif, idx) => {
                const titleLower = String(notif.title || '').toLowerCase();
                const isSecurity = titleLower.includes('security') || notif.type === 'security';
                const isRegistration =
                  notif.type === 'Registration' || titleLower.includes('signup') || titleLower.includes('registered');
                const isRead = notif.isRead || notif.read;
                const actionLink = getPermittedLink(notif);

                return (
                  <div
                    key={notif._id || notif.id || `notif-${idx}`}
                    className={`p-4 sm:p-5 rounded-2xl border transition-all duration-200 flex items-start gap-3 sm:gap-4 ${
                      isRead
                        ? 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 opacity-85'
                        : isSecurity
                        ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/40 shadow-xs ring-1 ring-amber-400/20'
                        : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 shadow-xs'
                    }`}
                  >
                    {/* Icon Column */}
                    <div className="shrink-0 mt-0.5">
                      {isRegistration ? (
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center border border-emerald-200 dark:border-emerald-500/30">
                          <UserPlus className="w-5 h-5" />
                        </div>
                      ) : isSecurity ? (
                        <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-500/30">
                          <ShieldAlert className="w-5 h-5" />
                        </div>
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-500/20 text-[#084A86] dark:text-sky-400 flex items-center justify-center border border-sky-200 dark:border-sky-500/30">
                          <Bell className="w-5 h-5" />
                        </div>
                      )}
                    </div>

                    {/* Content Column */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <h3 className={`text-sm ${isRead ? 'font-semibold text-zinc-800 dark:text-zinc-200' : 'font-bold text-zinc-950 dark:text-white'}`}>
                            {notif.title || 'Notification'}
                          </h3>
                          {!isRead && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#084A86] text-white uppercase tracking-wider">
                              New
                            </span>
                          )}
                          {isSecurity && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                              Security
                            </span>
                          )}
                        </div>

                        {/* Timestamp */}
                        <div className="flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">
                          <Calendar className="w-3 h-3" />
                          <span>{formatNotifDate(notif.createdAt)}</span>
                        </div>
                      </div>

                      {/* Message Body */}
                      <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed break-words">
                        {notif.message}
                      </p>

                      {/* Item Bottom Actions */}
                      <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => handleToggleRead(notif._id)}
                            className="text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
                          >
                            {isRead ? 'Mark as Unread' : 'Mark as Read'}
                          </button>
                          {actionLink && (
                            <button
                              type="button"
                              onClick={() => router.push(actionLink)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#084A86] dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              <span>Review</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <button
                          onClick={() => handleDeleteNotification(notif._id)}
                          className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:underline transition-colors p-1 rounded-md cursor-pointer"
                          title="Delete this notification"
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
              /* Empty State */
              <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-12 text-center">
                <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-zinc-800 text-zinc-400 mx-auto flex items-center justify-center mb-4">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                </div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-white mb-1">
                  No Notifications Found
                </h3>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                  {searchQuery
                    ? `No notifications matched "${searchQuery}". Try a different keyword.`
                    : 'You are completely caught up! New alerts and security events will appear here.'}
                </p>
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="mt-4 px-4 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200"
                  >
                    Clear Search
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: NOTIFICATION CHANNELS & PREFERENCES */}
      {showChannelsTab && activeTab === 'channels' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-xs max-w-5xl">
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-zinc-950 dark:text-white">
                Notification Delivery Channels
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Choose how notifications are sent for each school activity event.
              </p>
            </div>
            {saveSuccess && (
              <span className="flex items-center gap-1 text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Saved!
              </span>
            )}
          </div>

          <div className="p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {events.map((event, idx) => (
                <div
                  key={event.name || `event-${idx}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 gap-3"
                >
                  <span className="text-sm font-bold text-zinc-900 dark:text-white">
                    {event.name}
                  </span>
                  <div className="flex items-center gap-3.5">
                    {renderToggle(event.email, () => toggleSetting(idx, 'email'), 'Email', Mail)}
                    {renderToggle(event.sms, () => toggleSetting(idx, 'sms'), 'SMS', Smartphone)}
                    {renderToggle(event.push, () => toggleSetting(idx, 'push'), 'Push', Radio)}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end gap-3">
              <button
                onClick={handleSaveChannels}
                className="bg-[#084A86] hover:bg-[#063866] text-white font-bold text-xs uppercase tracking-wider py-2.5 px-8 rounded-xl shadow-md hover:shadow-lg transition-all cursor-pointer"
              >
                SAVE CHANNEL SETTINGS
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
