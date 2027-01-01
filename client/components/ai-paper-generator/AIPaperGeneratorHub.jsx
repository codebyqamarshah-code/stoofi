'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  LayoutDashboard,
  FileText,
  CalendarClock,
  BookCopy,
  Settings,
  ChevronRight,
  Plus,
  Search,
  Edit3,
  Download,
  KeyRound,
  Copy,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Shield,
  Loader2,
  HardDrive,
  Cpu
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import DigitalBookManager from './DigitalBookManager';
import GeneratePaperWizard from './GeneratePaperWizard';
import PaperEditorView from './PaperEditorView';
import { downloadExamPaperPdf, downloadAnswerKeyPdf } from '@/lib/examPaperPdf';

const ALLOWED_ROLES = ['Super Admin', 'Admin', 'Teacher'];
const ADMIN_ROLES = ['Super Admin', 'Admin'];

export default function AIPaperGeneratorHub({ activeSection = 'overview' }) {
  const router = useRouter();
  const { user } = useAuth();
  const userRole = user?.role || '';
  const isAdminOrSuper = ADMIN_ROLES.includes(userRole);
  const isAuthorized = ALLOWED_ROLES.includes(userRole);

  const [contextData, setContextData] = useState(null);
  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState('');

  // Active open paper in Paper Editor
  const [editingPaper, setEditingPaper] = useState(null);
  const [editingAnswerKey, setEditingAnswerKey] = useState(null);
  const [openingPaperId, setOpeningPaperId] = useState('');

  // Pre-selected textbook or reused history config when jumping to Generate tab across App Router routes
  const [preselectedTextbook, setPreselectedTextbook] = useState(null);
  const [reusedConfig, setReusedConfig] = useState(null);
  const [localTab, setLocalTab] = useState(activeSection);

  useEffect(() => {
    setLocalTab(activeSection);
    if (activeSection === 'generate' && typeof window !== 'undefined') {
      try {
        const storedTb = sessionStorage.getItem('aipg_preselected_textbook');
        if (storedTb) {
          setPreselectedTextbook(JSON.parse(storedTb));
          setTimeout(() => {
            try { sessionStorage.removeItem('aipg_preselected_textbook'); } catch {}
          }, 1500);
        }
        const storedCfg = sessionStorage.getItem('aipg_reused_config');
        if (storedCfg) {
          setReusedConfig(JSON.parse(storedCfg));
          setTimeout(() => {
            try { sessionStorage.removeItem('aipg_reused_config'); } catch {}
          }, 1500);
        }
      } catch {
        // Ignore corrupted sessionStorage handoff
      }
    }
  }, [activeSection]);

  // Saved Papers State
  const [savedPapers, setSavedPapers] = useState([]);
  const [papersLoading, setPapersLoading] = useState(false);
  const [paperSearch, setPaperSearch] = useState('');
  const [paperStatusFilter, setPaperStatusFilter] = useState('All');
  const [paperDifficultyFilter, setPaperDifficultyFilter] = useState('All');
  const [busyPaperAction, setBusyPaperAction] = useState('');

  // History State
  const [historyLogs, setHistoryLogs] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyActionFilter, setHistoryActionFilter] = useState('All');

  // Settings State
  const [settingsForm, setSettingsForm] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAcademicContext = useCallback(async () => {
    if (!isAuthorized) return;
    try {
      setContextLoading(true);
      setContextError('');
      const res = await api.get('/ai-paper-generator/academic-context');
      if (res?.success && res.data) {
        setContextData(res.data);
        setSettingsForm({
          ...res.data.moduleSettings,
          instructionsText: (res.data.moduleSettings?.defaultInstructions || []).join('\n')
        });
      }
    } catch (err) {
      setContextError(err.message || 'Failed to load AI Paper Generator context.');
    } finally {
      setContextLoading(false);
    }
  }, [isAuthorized]);

  const loadSavedPapers = useCallback(async () => {
    if (!isAuthorized) return;
    try {
      setPapersLoading(true);
      const res = await api.get('/ai-paper-generator/papers');
      if (res?.success && Array.isArray(res.data)) {
        setSavedPapers(res.data);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load saved papers.');
    } finally {
      setPapersLoading(false);
    }
  }, [isAuthorized]);

  const loadHistory = useCallback(async () => {
    if (!isAuthorized) return;
    try {
      setHistoryLoading(true);
      const res = await api.get('/ai-paper-generator/history?limit=100');
      if (res?.success && Array.isArray(res.data)) {
        setHistoryLogs(res.data);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load paper history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [isAuthorized]);

  useEffect(() => {
    loadAcademicContext();
  }, [loadAcademicContext]);

  useEffect(() => {
    if (localTab === 'saved') loadSavedPapers();
    if (localTab === 'history') loadHistory();
  }, [localTab, loadSavedPapers, loadHistory]);

  const switchSection = (sectionId, routeHref) => {
    setEditingPaper(null);
    setEditingAnswerKey(null);
    setLocalTab(sectionId);
    if (routeHref) {
      router.push(routeHref);
    }
  };

  const handleOpenPaperInEditor = async (paperId) => {
    try {
      setOpeningPaperId(paperId);
      const res = await api.get(
        `/ai-paper-generator/papers/${paperId}?includeAnswerKey=true`
      );
      if (res?.success && res.data?.paper) {
        setEditingPaper(res.data.paper);
        setEditingAnswerKey(res.data.answerKey || null);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to open paper in editor.');
    } finally {
      setOpeningPaperId('');
    }
  };

  const handleQuickDownloadPaperPdf = async (paperSummary) => {
    try {
      setBusyPaperAction(`pdf-${paperSummary._id}`);
      const res = await api.get(`/ai-paper-generator/papers/${paperSummary._id}`);
      if (!res?.success || !res.data?.paper) return;
      let fullPaper = res.data.paper;

      if (fullPaper.status === 'Draft') {
        const ok = window.confirm(
          `"${fullPaper.paperTitle}" is still a Draft. Open it in the Paper Editor to review and approve before downloading?`
        );
        if (ok) {
          await handleOpenPaperInEditor(fullPaper._id);
        }
        return;
      }

      downloadExamPaperPdf({
        paper: fullPaper,
        institution: contextData?.institution,
        showAnswerLines: contextData?.moduleSettings?.showAnswerLinesInPdf !== false
      });
      api.post('/ai-paper-generator/history', {
        paperId: fullPaper._id,
        action: 'EXPORTED_PAPER_PDF'
      }).catch(() => null);
      toast.success('Examination Paper PDF downloaded.');
    } catch (err) {
      toast.error(err.message || 'Failed to download PDF.');
    } finally {
      setBusyPaperAction('');
    }
  };

  const handleQuickDownloadAnswerKey = async (paperSummary) => {
    try {
      setBusyPaperAction(`key-${paperSummary._id}`);
      const [pRes, kRes] = await Promise.all([
        api.get(`/ai-paper-generator/papers/${paperSummary._id}`),
        api.get(`/ai-paper-generator/papers/${paperSummary._id}/answer-key`)
      ]);
      if (pRes?.success && kRes?.success) {
        downloadAnswerKeyPdf({
          paper: pRes.data.paper,
          answerKey: kRes.data,
          institution: contextData?.institution
        });
        api.post('/ai-paper-generator/history', {
          paperId: paperSummary._id,
          action: 'EXPORTED_ANSWER_KEY_PDF'
        }).catch(() => null);
        toast.success('Separate Confidential Answer Key PDF downloaded.');
      }
    } catch (err) {
      toast.error(err.message || 'Failed to download Answer Key.');
    } finally {
      setBusyPaperAction('');
    }
  };

  const handleDuplicateOrRegeneratePaper = async (paperItem, scope = 'duplicate') => {
    try {
      setBusyPaperAction(`${scope}-${paperItem._id}`);
      const res = await api.post(
        `/ai-paper-generator/papers/${paperItem._id}/regenerate`,
        { scope },
        { timeout: 90000 }
      );
      if (res?.success && res.data?.paper) {
        toast.success(res.message);
        setEditingPaper(res.data.paper);
        setEditingAnswerKey(res.data.answerKey || null);
        loadAcademicContext();
      }
    } catch (err) {
      toast.error(err.message || 'Operation failed.');
    } finally {
      setBusyPaperAction('');
    }
  };

  const handleDeletePaper = async (paperItem) => {
    if (
      !window.confirm(
        `Permanently delete "${paperItem.paperTitle}" and its separate Answer Key?`
      )
    ) {
      return;
    }
    try {
      setBusyPaperAction(`del-${paperItem._id}`);
      const res = await api.delete(`/ai-paper-generator/papers/${paperItem._id}`);
      if (res?.success) {
        toast.success('Paper deleted.');
        setSavedPapers((prev) => prev.filter((p) => p._id !== paperItem._id));
        loadAcademicContext();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to delete paper.');
    } finally {
      setBusyPaperAction('');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!isAdminOrSuper || !settingsForm) return;
    try {
      setSavingSettings(true);
      const res = await api.put('/ai-paper-generator/settings', {
        ...settingsForm,
        defaultInstructions: String(settingsForm.instructionsText || '')
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
      });
      if (res?.success) {
        toast.success('Module settings saved successfully!');
        await loadAcademicContext();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const filteredSavedPapers = useMemo(() => {
    const q = paperSearch.trim().toLowerCase();
    return savedPapers.filter((p) => {
      if (paperStatusFilter !== 'All' && p.status !== paperStatusFilter) return false;
      if (paperDifficultyFilter !== 'All' && p.difficulty !== paperDifficultyFilter) return false;
      if (!q) return true;
      return (
        p.paperTitle?.toLowerCase().includes(q) ||
        p.subject?.toLowerCase().includes(q) ||
        p.className?.toLowerCase().includes(q) ||
        p.textbookTitle?.toLowerCase().includes(q) ||
        p.createdByName?.toLowerCase().includes(q)
      );
    });
  }, [savedPapers, paperSearch, paperStatusFilter, paperDifficultyFilter]);

  const filteredHistory = useMemo(() => {
    if (historyActionFilter === 'All') return historyLogs;
    return historyLogs.filter((h) => h.action === historyActionFilter);
  }, [historyLogs, historyActionFilter]);

  // Strict Client-Side Role Guard (Defense-in-Depth)
  if (!isAuthorized || (localTab === 'settings' && !isAdminOrSuper)) {
    return (
      <div className="max-w-lg mx-auto my-16 bg-white border border-rose-200 rounded-2xl p-8 text-center shadow-sm space-y-4">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
          <Shield className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-black text-zinc-950">403 — Access Denied</h2>
        <p className="text-xs text-zinc-600 leading-relaxed">
          Your role (<strong>{userRole || 'Unauthorized'}</strong>) is not permitted to access this AI Paper Generator section.
        </p>
      </div>
    );
  }

  const navItems = [
    { id: 'overview', label: 'Dashboard / Overview', href: '/dashboard/ai-paper-generator', icon: LayoutDashboard },
    { id: 'generate', label: 'Generate New Paper', href: '/dashboard/ai-paper-generator/generate', icon: Sparkles },
    { id: 'saved', label: 'Saved Papers', href: '/dashboard/ai-paper-generator/saved', icon: FileText },
    { id: 'history', label: 'Paper History', href: '/dashboard/ai-paper-generator/history', icon: CalendarClock },
    { id: 'books', label: 'Digital Book Management', href: '/dashboard/ai-paper-generator/books', icon: BookCopy },
    ...(isAdminOrSuper
      ? [{ id: 'settings', label: 'Settings', href: '/dashboard/ai-paper-generator/settings', icon: Settings }]
      : [])
  ];

  // If a paper is open in the interactive Paper Editor, render PaperEditorView directly
  if (editingPaper) {
    return (
      <div className="space-y-4">
        <PaperEditorView
          initialPaper={editingPaper}
          initialAnswerKey={editingAnswerKey}
          institution={contextData?.institution}
          moduleSettings={contextData?.moduleSettings}
          onBack={() => {
            setEditingPaper(null);
            setEditingAnswerKey(null);
            loadAcademicContext();
            if (localTab === 'saved') loadSavedPapers();
          }}
          onPaperUpdated={(updatedPaper, updatedKey) => {
            setEditingPaper(updatedPaper);
            if (updatedKey) setEditingAnswerKey(updatedKey);
          }}
        />
      </div>
    );
  }

  const metrics = contextData?.metrics || {};
  const aiStatus = contextData?.aiStatus || {};
  const storageStatus = contextData?.storageStatus || {};
  const teacherScope = contextData?.teacherScope || {};

  return (
    <div className="space-y-6">
      {/* Top Module Header & Breadcrumbs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#084A86]/10 text-[#084A86]">
              <Sparkles className="w-6 h-6" />
            </span>
            AI Paper Generator
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-1">
            Textbook-grounded AI examination builder with chapter boundary detection, interactive Paper Editor, and separate Answer Key PDFs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center text-xs text-zinc-500 font-medium mr-2">
            <Link href="/dashboard" className="hover:text-zinc-900">
              Dashboard
            </Link>
            <ChevronRight className="w-3.5 h-3.5 mx-1 text-zinc-400" />
            <span className="font-bold text-zinc-950">AI Paper Generator</span>
          </div>

          <Button
            type="button"
            onClick={() => {
              setPreselectedTextbook(null);
              setReusedConfig(null);
              switchSection('generate', '/dashboard/ai-paper-generator/generate');
            }}
            style={{ backgroundColor: '#084A86' }}
            className="h-9 px-4 rounded-xl text-xs font-bold text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Generate New Paper
          </Button>
        </div>
      </div>

      {/* Horizontal Section Tabs */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-1.5 shadow-xs flex flex-wrap items-center gap-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = localTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchSection(item.id, item.href)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#084A86] text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {contextError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between gap-3">
          <span>{contextError}</span>
          <Button
            type="button"
            variant="outline"
            onClick={loadAcademicContext}
            className="h-8 text-xs font-bold rounded-lg cursor-pointer"
          >
            Retry
          </Button>
        </div>
      )}

      {contextLoading && !contextData ? (
        <div className="bg-white border border-zinc-200 rounded-2xl p-14 text-center text-xs font-semibold text-zinc-500">
          <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-[#084A86]" />
          Loading Stoofi AI Paper Generator workspace...
        </div>
      ) : (
        <>
          {/* ── SECTION 1: DASHBOARD / OVERVIEW ── */}
          {localTab === 'overview' && (
            <div className="space-y-6">
              {userRole === 'Teacher' && teacherScope.isRestricted && (
                <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-xs text-[#084A86] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>Assigned Teacher Academic Scope:</strong>{' '}
                    {teacherScope.subjects?.length > 0 && `Subjects: ${teacherScope.subjects.join(', ')} `}
                    {teacherScope.classes?.length > 0 && `• Classes: ${teacherScope.classes.join(', ')}`}
                  </div>
                </div>
              )}

              {/* KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-500 uppercase">Digital Textbooks</span>
                    <BookCopy className="w-4 h-4 text-[#084A86]" />
                  </div>
                  <div className="text-2xl font-black text-zinc-950 mt-2">
                    {metrics.readyTextbooks || 0}{' '}
                    <span className="text-xs font-semibold text-zinc-400">
                      / {metrics.totalTextbooks || 0} Ready
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                    {metrics.totalChapters || 0} Extracted Chapters Indexed
                  </div>
                </div>

                <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-500 uppercase">Generated Papers</span>
                    <FileText className="w-4 h-4 text-[#009966]" />
                  </div>
                  <div className="text-2xl font-black text-zinc-950 mt-2">
                    {metrics.totalPapers || 0}
                  </div>
                  <div className="text-[11px] text-zinc-500 font-semibold mt-1">
                    {metrics.draftPapers || 0} Drafts • {metrics.approvedPapers || 0} Approved •{' '}
                    {metrics.finalizedPapers || 0} Finalized
                  </div>
                </div>

                <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-500 uppercase">AI Engine Status</span>
                    <Cpu className="w-4 h-4 text-[#084A86]" />
                  </div>
                  <div className="text-sm font-black text-zinc-950 mt-2 truncate">
                    {aiStatus.model || 'gemini-3.5-flash-lite'}
                  </div>
                  <div className="mt-1">
                    {aiStatus.configured ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Gemini API Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600">
                        <AlertCircle className="w-3.5 h-3.5" /> GEMINI_API_KEY Missing
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-500 uppercase">PDF Storage</span>
                    <HardDrive className="w-4 h-4 text-[#009966]" />
                  </div>
                  <div className="text-sm font-black text-zinc-950 mt-2 truncate">
                    {storageStatus.r2Configured ? 'Cloudflare R2' : 'MongoDB GridFS'}
                  </div>
                  <div className="text-[11px] text-zinc-500 font-semibold mt-1 truncate">
                    Max {storageStatus.maxPdfSizeMb || 25} MB/PDF • Persistent Binary
                  </div>
                </div>
              </div>

              {/* Recent Papers & Activity */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                <div className="xl:col-span-7 bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-zinc-950">Recent Examination Papers</h3>
                    <button
                      type="button"
                      onClick={() => switchSection('saved', '/dashboard/ai-paper-generator/saved')}
                      className="text-xs font-bold text-[#084A86] hover:underline cursor-pointer"
                    >
                      View All Saved Papers
                    </button>
                  </div>

                  {(contextData?.recentPapers || []).length === 0 ? (
                    <div className="p-10 text-center space-y-2">
                      <Sparkles className="w-8 h-8 text-zinc-300 mx-auto" />
                      <div className="text-xs font-bold text-zinc-800">No Papers Generated Yet</div>
                      <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                        Upload a textbook PDF in Digital Book Management, select chapters, and generate your first AI examination paper.
                      </p>
                      <div className="flex justify-center gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => switchSection('books', '/dashboard/ai-paper-generator/books')}
                          className="h-8 text-xs font-bold rounded-xl cursor-pointer"
                        >
                          1. Upload Textbook PDF
                        </Button>
                        <Button
                          type="button"
                          onClick={() => switchSection('generate', '/dashboard/ai-paper-generator/generate')}
                          style={{ backgroundColor: '#084A86' }}
                          className="h-8 text-xs font-bold text-white rounded-xl cursor-pointer"
                        >
                          2. Generate Paper
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-100">
                      {contextData.recentPapers.map((p) => (
                        <div
                          key={p._id}
                          className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-zinc-50"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-zinc-950">{p.paperTitle}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  p.status === 'Finalized'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : p.status === 'Approved'
                                      ? 'bg-sky-100 text-[#084A86]'
                                      : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {p.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-500 mt-0.5">
                              {p.subject} • {p.className} • {p.totalMarks} Marks • {p.difficulty} •{' '}
                              {p.language}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              disabled={openingPaperId === p._id}
                              onClick={() => handleOpenPaperInEditor(p._id)}
                              className="h-8 px-3 text-xs font-bold rounded-lg cursor-pointer"
                            >
                              {openingPaperId === p._id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <>
                                  <Edit3 className="w-3.5 h-3.5 mr-1" /> Open Editor
                                </>
                              )}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="xl:col-span-5 bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-zinc-950">Recent Generation Activity</h3>
                    <button
                      type="button"
                      onClick={() => switchSection('history', '/dashboard/ai-paper-generator/history')}
                      className="text-xs font-bold text-[#084A86] hover:underline cursor-pointer"
                    >
                      Full History
                    </button>
                  </div>

                  {(contextData?.recentHistory || []).length === 0 ? (
                    <div className="p-10 text-center text-xs text-zinc-500">
                      Paper generation and export events will appear here.
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-100 max-h-80 overflow-y-auto">
                      {contextData.recentHistory.map((h) => (
                        <div key={h._id} className="px-5 py-3 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-zinc-900 truncate">
                              {h.paperTitle || h.subject || 'Paper Event'}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 shrink-0">
                              {h.action}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {h.notes || `${h.subject} (${h.className})`}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            {h.performedByName} • {new Date(h.createdAt).toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── SECTION 2: GENERATE NEW PAPER ── */}
          {localTab === 'generate' && (
            <GeneratePaperWizard
              academicContext={contextData}
              preselectedTextbook={preselectedTextbook}
              initialConfig={reusedConfig}
              onNavigateToBooks={() => switchSection('books', '/dashboard/ai-paper-generator/books')}
              onGeneratedPaper={(paper, answerKey) => {
                setEditingPaper(paper);
                setEditingAnswerKey(answerKey);
                loadAcademicContext();
              }}
            />
          )}

          {/* ── SECTION 3: SAVED PAPERS ── */}
          {localTab === 'saved' && (
            <div className="bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-zinc-950">
                    Saved Examination Papers ({filteredSavedPapers.length})
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Reopen drafts in the Paper Editor, download official A4 exam PDFs, download separate Answer Keys, or duplicate/regenerate papers.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="text"
                      value={paperSearch}
                      onChange={(e) => setPaperSearch(e.target.value)}
                      placeholder="Search title, subject, class..."
                      className="w-full pl-8 pr-3 h-9 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
                    />
                  </div>

                  <select
                    value={paperStatusFilter}
                    onChange={(e) => setPaperStatusFilter(e.target.value)}
                    className="h-9 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Draft">Draft</option>
                    <option value="Approved">Approved</option>
                    <option value="Finalized">Finalized</option>
                  </select>

                  <select
                    value={paperDifficultyFilter}
                    onChange={(e) => setPaperDifficultyFilter(e.target.value)}
                    className="h-9 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold"
                  >
                    <option value="All">All Difficulties</option>
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                    <option value="Mixed">Mixed</option>
                  </select>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={loadSavedPapers}
                    className="h-9 px-3 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${papersLoading ? 'animate-spin' : ''}`} />
                  </Button>
                </div>
              </div>

              {papersLoading ? (
                <div className="p-12 text-center text-xs text-zinc-500 font-semibold">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#084A86]" />
                  Loading saved papers...
                </div>
              ) : filteredSavedPapers.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <FileText className="w-10 h-10 text-zinc-300 mx-auto" />
                  <h4 className="text-sm font-bold text-zinc-800">No Saved Papers Found</h4>
                  <p className="text-xs text-zinc-500">
                    Generate a new paper to review, save drafts, and export official PDFs.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-600 uppercase">
                        <th className="py-3 px-4">Paper Title &amp; Textbook</th>
                        <th className="py-3 px-4">Class &amp; Subject</th>
                        <th className="py-3 px-4">Marks &amp; Config</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Created</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 text-xs">
                      {filteredSavedPapers.map((p) => (
                        <tr key={p._id} className="hover:bg-zinc-50/70">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-zinc-950">{p.paperTitle}</div>
                            <div className="text-[11px] text-zinc-500">
                              {p.textbookTitle || 'Digital Textbook'} •{' '}
                              {(p.selectedChapters || []).length} Chapter(s)
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-[#084A86]">{p.subject}</div>
                            <div className="text-[11px] text-zinc-500">
                              {p.className}
                              {p.section ? ` (${p.section})` : ''}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-zinc-900">{p.totalMarks} Marks</div>
                            <div className="text-[11px] text-zinc-500">
                              {p.difficulty} • {p.language} • {p.duration}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                p.status === 'Finalized'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : p.status === 'Approved'
                                    ? 'bg-sky-100 text-[#084A86]'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-[11px] text-zinc-500">
                            <div className="font-semibold text-zinc-700">{p.createdByName}</div>
                            <div>{new Date(p.createdAt).toLocaleDateString('en-GB')}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenPaperInEditor(p._id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#084A86] text-white font-bold text-[11px] cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" /> Edit / Preview
                              </button>

                              <button
                                type="button"
                                disabled={Boolean(busyPaperAction)}
                                onClick={() => handleQuickDownloadPaperPdf(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-bold text-[11px] cursor-pointer"
                                title="Download Student Exam Paper PDF"
                              >
                                <Download className="w-3 h-3" /> PDF
                              </button>

                              <button
                                type="button"
                                disabled={Boolean(busyPaperAction)}
                                onClick={() => handleQuickDownloadAnswerKey(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                                title="Download Separate Answer Key PDF"
                              >
                                <KeyRound className="w-3 h-3" /> Key
                              </button>

                              <button
                                type="button"
                                disabled={Boolean(busyPaperAction)}
                                onClick={() => handleDuplicateOrRegeneratePaper(p, 'duplicate')}
                                className="p-1.5 rounded-lg text-zinc-600 hover:text-[#084A86] hover:bg-sky-50 cursor-pointer"
                                title="Duplicate Paper"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                disabled={Boolean(busyPaperAction)}
                                onClick={() => handleDuplicateOrRegeneratePaper(p, 'full')}
                                className="p-1.5 rounded-lg text-zinc-600 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                                title="Regenerate New Paper with Same Configuration"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                disabled={Boolean(busyPaperAction)}
                                onClick={() => handleDeletePaper(p)}
                                className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete Paper"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── SECTION 4: PAPER HISTORY ── */}
          {localTab === 'history' && (
            <div className="bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-zinc-950">
                    Paper Generation &amp; Audit History ({filteredHistory.length})
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Complete chronological log of AI generations, section/question regenerations, approvals, and PDF downloads.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={historyActionFilter}
                    onChange={(e) => setHistoryActionFilter(e.target.value)}
                    className="h-9 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold"
                  >
                    <option value="All">All Actions</option>
                    <option value="GENERATED">Generated</option>
                    <option value="REGENERATED_PAPER">Regenerated Paper</option>
                    <option value="REGENERATED_SECTION">Regenerated Section</option>
                    <option value="REGENERATED_QUESTION">Regenerated Question</option>
                    <option value="APPROVED">Approved</option>
                    <option value="FINALIZED">Finalized</option>
                    <option value="DUPLICATED">Duplicated</option>
                    <option value="EXPORTED_PAPER_PDF">Exported Paper PDF</option>
                    <option value="EXPORTED_ANSWER_KEY_PDF">Exported Answer Key</option>
                  </select>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={loadHistory}
                    className="h-9 px-3 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                  </Button>
                </div>
              </div>

              {historyLoading ? (
                <div className="p-12 text-center text-xs text-zinc-500 font-semibold">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#084A86]" />
                  Loading generation history...
                </div>
              ) : filteredHistory.length === 0 ? (
                <div className="p-12 text-center text-xs text-zinc-500">
                  No paper history entries recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-600 uppercase">
                        <th className="py-3 px-4">Timestamp</th>
                        <th className="py-3 px-4">Action</th>
                        <th className="py-3 px-4">Paper &amp; Subject</th>
                        <th className="py-3 px-4">AI Model &amp; Details</th>
                        <th className="py-3 px-4">Performed By</th>
                        <th className="py-3 px-4 text-right">Quick Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 text-xs">
                      {filteredHistory.map((h) => (
                        <tr key={h._id} className="hover:bg-zinc-50/70">
                          <td className="py-3 px-4 text-[11px] text-zinc-500 whitespace-nowrap">
                            {new Date(h.createdAt).toLocaleString()}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 text-[10px] font-bold text-zinc-800">
                              {h.action}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-zinc-950">{h.paperTitle || '—'}</div>
                            <div className="text-[11px] text-zinc-500">
                              {[h.subject, h.className, h.totalMarks ? `${h.totalMarks}M` : '']
                                .filter(Boolean)
                                .join(' • ')}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[11px] text-zinc-600 max-w-sm">
                            <div>{h.notes}</div>
                            {h.aiModel && (
                              <div className="text-[10px] text-zinc-400">
                                Model: {h.aiModel}
                                {h.durationMs ? ` • ${(h.durationMs / 1000).toFixed(1)}s` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[11px]">
                            <div className="font-semibold text-zinc-800">{h.performedByName}</div>
                            <div className="text-zinc-400">{h.performedByRole}</div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {h.paperId && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenPaperInEditor(h.paperId)}
                                  className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-[11px] font-bold text-zinc-800 cursor-pointer"
                                >
                                  Open Paper
                                </button>
                              )}
                              {h.configSnapshot?.textbookId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    try {
                                      sessionStorage.setItem(
                                        'aipg_reused_config',
                                        JSON.stringify(h.configSnapshot)
                                      );
                                      sessionStorage.removeItem('aipg_preselected_textbook');
                                    } catch {}
                                    setReusedConfig(h.configSnapshot);
                                    switchSection('generate', '/dashboard/ai-paper-generator/generate');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#084A86] border border-sky-200 text-[11px] font-bold cursor-pointer"
                                >
                                  Reuse Config
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── SECTION 5: DIGITAL BOOK MANAGEMENT ── */}
          {localTab === 'books' && (
            <DigitalBookManager
              academicContext={contextData}
              userRole={userRole}
              onRefreshContext={loadAcademicContext}
              onSelectTextbookForPaper={(tb) => {
                try {
                  sessionStorage.setItem('aipg_preselected_textbook', JSON.stringify(tb));
                  sessionStorage.removeItem('aipg_reused_config');
                } catch {}
                setPreselectedTextbook(tb);
                setReusedConfig(null);
                switchSection('generate', '/dashboard/ai-paper-generator/generate');
              }}
            />
          )}

          {/* ── SECTION 6: SETTINGS (SUPER ADMIN & ADMIN ONLY) ── */}
          {localTab === 'settings' && isAdminOrSuper && settingsForm && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveSettings}
                className="xl:col-span-8 bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-5"
              >
                <div className="border-b border-zinc-100 pb-3">
                  <h2 className="text-base font-bold text-zinc-950">
                    AI Paper Generator Configuration
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Manage Gemini model defaults, examination formatting, and Teacher permissions.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-zinc-700 uppercase">
                      Default Gemini Model
                    </Label>
                    <Input
                      value={settingsForm.defaultModel || ''}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, defaultModel: e.target.value }))
                      }
                      placeholder="gemini-3.5-flash-lite"
                      className="h-9 text-xs bg-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-zinc-700 uppercase">
                      Default Exam Duration
                    </Label>
                    <Input
                      value={settingsForm.defaultDuration || ''}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, defaultDuration: e.target.value }))
                      }
                      className="h-9 text-xs bg-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-zinc-700 uppercase">
                      Default Difficulty
                    </Label>
                    <select
                      value={settingsForm.defaultDifficulty || 'Medium'}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, defaultDifficulty: e.target.value }))
                      }
                      className="w-full h-9 rounded-md border border-zinc-300 bg-white px-3 text-xs font-semibold"
                    >
                      <option value="Easy">Easy</option>
                      <option value="Medium">Medium</option>
                      <option value="Hard">Hard</option>
                      <option value="Mixed">Mixed</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-zinc-700 uppercase">
                      Default Paper Language
                    </Label>
                    <select
                      value={settingsForm.defaultLanguage || 'English'}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, defaultLanguage: e.target.value }))
                      }
                      className="w-full h-9 rounded-md border border-zinc-300 bg-white px-3 text-xs font-semibold"
                    >
                      <option value="English">English</option>
                      <option value="Urdu">Urdu</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-zinc-700 uppercase">
                      Max Textbook PDF Upload Size (MB)
                    </Label>
                    <Input
                      type="number"
                      min="1"
                      max="100"
                      value={settingsForm.maxPdfSizeMb || 25}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          maxPdfSizeMb: Number(e.target.value) || 25
                        }))
                      }
                      className="h-9 text-xs bg-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-zinc-700 uppercase">
                      Max Chapter Context Sent to AI (Characters)
                    </Label>
                    <Input
                      type="number"
                      min="4000"
                      max="150000"
                      step="2000"
                      value={settingsForm.maxChapterCharsForAi || 48000}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          maxChapterCharsForAi: Number(e.target.value) || 48000
                        }))
                      }
                      className="h-9 text-xs bg-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700 uppercase">
                    Default Student General Instructions (One per line)
                  </Label>
                  <textarea
                    rows={3}
                    value={settingsForm.instructionsText || ''}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, instructionsText: e.target.value }))
                    }
                    className="w-full rounded-xl border border-zinc-300 bg-white p-2.5 text-xs"
                  />
                </div>

                <div className="space-y-2.5 pt-2 border-t border-zinc-100">
                  <h3 className="text-xs font-bold uppercase text-zinc-500">
                    Permissions &amp; PDF Print Options
                  </h3>

                  {[
                    {
                      key: 'enforceTeacherSubjectAssignment',
                      label: 'Enforce Teacher assigned Subject & Class permissions where configured in ERP'
                    },
                    {
                      key: 'allowTeacherTextbookUpload',
                      label: 'Allow Teachers to upload Digital Textbook PDFs for their subjects'
                    },
                    {
                      key: 'allowTeacherDeleteOwnPapers',
                      label: 'Allow Teachers to delete their own saved draft/generated papers'
                    },
                    {
                      key: 'showAnswerLinesInPdf',
                      label: 'Include ruled answer-writing lines for Short & Long questions in Student PDF'
                    },
                    {
                      key: 'showSourceCitationsInEditor',
                      label: 'Display verified textbook chapter & page citations inside Paper Editor'
                    }
                  ].map((opt) => (
                    <label
                      key={opt.key}
                      className="flex items-center gap-2.5 text-xs font-semibold text-zinc-800 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(settingsForm[opt.key])}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, [opt.key]: e.target.checked }))
                        }
                        className="rounded border-zinc-300 text-[#084A86]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>

                <div className="flex justify-end pt-3">
                  <Button
                    type="submit"
                    disabled={savingSettings}
                    style={{ backgroundColor: '#084A86' }}
                    className="h-9 px-6 rounded-xl text-xs font-bold text-white cursor-pointer"
                  >
                    {savingSettings ? 'Saving Settings...' : 'Save Module Settings'}
                  </Button>
                </div>
              </form>

              {/* Environment & Storage Infrastructure Panel */}
              <div className="xl:col-span-4 space-y-4">
                <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-3">
                  <h3 className="text-sm font-bold text-zinc-950">
                    Server AI &amp; Storage Diagnostics
                  </h3>

                  <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs space-y-1">
                    <div className="font-bold text-zinc-900">Google Gemini Integration</div>
                    <div>
                      Status:{' '}
                      <strong className={aiStatus.configured ? 'text-emerald-700' : 'text-rose-600'}>
                        {aiStatus.configured ? 'Configured (Server-Side Key Active)' : 'Missing GEMINI_API_KEY'}
                      </strong>
                    </div>
                    <div>
                      Active Model: <code>{aiStatus.model}</code>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs space-y-1">
                    <div className="font-bold text-zinc-900">Persistent File Storage Adapter</div>
                    <div>
                      Active Provider: <strong className="text-[#084A86]">{storageStatus.providerLabel}</strong>
                    </div>
                    <div>
                      Bucket: <code>{storageStatus.bucketName}</code>
                    </div>
                    <p className="text-[11px] text-zinc-500 pt-1">
                      To switch from MongoDB GridFS binary storage to Cloudflare R2 (10 GB Free Tier), set{' '}
                      <code>R2_ACCOUNT_ID</code>, <code>R2_ACCESS_KEY_ID</code>,{' '}
                      <code>R2_SECRET_ACCESS_KEY</code>, and <code>R2_BUCKET_NAME</code> in your server environment variables.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
