'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  UploadCloud,
  BookOpen,
  FileText,
  Search,
  Eye,
  Download,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Edit3,
  Plus,
  X,
  Sparkles,
  ScanText,
  Layers
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function formatBytes(bytes = 0) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function getAuthToken() {
  if (typeof window === 'undefined') return '';
  return (
    localStorage.getItem('token') ||
    sessionStorage.getItem('token') ||
    (() => {
      try {
        const raw = localStorage.getItem('auth-storage') || sessionStorage.getItem('auth-storage');
        if (raw) return JSON.parse(raw)?.state?.token || '';
      } catch {}
      return '';
    })()
  );
}

export default function DigitalBookManager({
  academicContext,
  userRole,
  onSelectTextbookForPaper,
  onRefreshContext
}) {
  const [textbooks, setTextbooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [search, setSearch] = useState('');
  const [filterSubject, setFilterSubject] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');

  // Upload Form State
  const [linkMode, setLinkMode] = useState('existing'); // 'existing' | 'new'
  const [selectedBookId, setSelectedBookId] = useState('');
  const [form, setForm] = useState({
    title: '',
    subject: '',
    className: '',
    categoryId: '',
    category: 'Textbook',
    author: '',
    publisher: '',
    bookNo: '',
    isbnNo: '',
    language: 'English',
    replaceExisting: false
  });
  const [pdfFile, setPdfFile] = useState(null);
  const fileInputRef = useRef(null);
  const replaceInputRef = useRef(null);
  const [replacingTextbook, setReplacingTextbook] = useState(null);

  // Chapter Manager & Preview Modal State
  const [activeTextbook, setActiveTextbook] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [chapterSearch, setChapterSearch] = useState('');
  const [previewChapter, setPreviewChapter] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [editingBoundaries, setEditingBoundaries] = useState(false);
  const [boundaryDraft, setBoundaryDraft] = useState([]);
  const [savingBoundaries, setSavingBoundaries] = useState(false);
  const [reprocessingId, setReprocessingId] = useState(null);

  // PDF Viewer Modal State
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('');
  const [pdfPreviewTitle, setPdfPreviewTitle] = useState('');

  const libraryBooks = academicContext?.libraryBooks || [];
  const classes = academicContext?.classes || [];
  const subjects = academicContext?.subjects || [];
  const bookCategories = academicContext?.bookCategories || [];
  const maxPdfMb = academicContext?.storageStatus?.maxPdfSizeMb || 25;
  const allowUpload =
    userRole !== 'Teacher' || academicContext?.moduleSettings?.allowTeacherTextbookUpload !== false;

  const fetchTextbooks = async () => {
    try {
      setLoading(true);
      const res = await api.get('/ai-paper-generator/textbooks');
      if (res?.success && Array.isArray(res.data)) {
        setTextbooks(res.data);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load digital textbooks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTextbooks();
  }, []);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  const handleSelectLibraryBook = (bookId) => {
    setSelectedBookId(bookId);
    const found = libraryBooks.find((b) => String(b._id) === String(bookId));
    if (found) {
      setForm((prev) => ({
        ...prev,
        title: found.title || '',
        subject: found.subject || prev.subject,
        className: found.className || prev.className,
        categoryId: found.categoryId || '',
        category: found.category || 'Textbook',
        author: found.author || '',
        publisher: found.publisher || '',
        bookNo: found.bookNo || '',
        isbnNo: found.isbnNo || '',
        replaceExisting: Boolean(found.hasDigitalTextbook)
      }));
    }
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!pdfFile) {
      toast.error('Please select a PDF textbook file to upload.');
      return;
    }
    if (!/\.pdf$/i.test(pdfFile.name)) {
      toast.error('Only .pdf textbook files are supported.');
      return;
    }
    if (pdfFile.size > maxPdfMb * 1024 * 1024) {
      toast.error(`PDF exceeds maximum allowed size of ${maxPdfMb} MB.`);
      return;
    }
    if (linkMode === 'existing' && !selectedBookId) {
      toast.error('Please select an existing Library Book or switch to "Create New Library Book".');
      return;
    }
    if (!form.title.trim() || !form.subject.trim()) {
      toast.error('Book Title and Subject are required.');
      return;
    }

    try {
      setUploading(true);
      setUploadStage('Uploading PDF & extracting textbook chapters...');

      const fd = new FormData();
      fd.append('file', pdfFile);
      fd.append('bookId', linkMode === 'existing' ? selectedBookId : 'NEW');
      fd.append('title', form.title.trim());
      fd.append('subject', form.subject.trim());
      fd.append('className', form.className.trim());
      fd.append('categoryId', form.categoryId);
      fd.append('category', form.category);
      fd.append('author', form.author.trim());
      fd.append('publisher', form.publisher.trim());
      fd.append('bookNo', form.bookNo.trim());
      fd.append('isbnNo', form.isbnNo.trim());
      fd.append('language', form.language);
      fd.append('replaceExisting', String(form.replaceExisting));

      const token = getAuthToken();
      const response = await fetch('/api/ai-paper-generator/textbooks', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd
      });
      const res = await response.json();

      if (!response.ok || !res.success) {
        throw new Error(res.message || 'Upload failed.');
      }

      if (res.data?.textbook?.processingStatus === 'Completed') {
        toast.success(res.message || 'Textbook uploaded and chapters extracted!');
      } else {
        toast.error(res.message || 'Uploaded, but text extraction requires OCR or manual review.');
      }

      setPdfFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (linkMode === 'new') {
        setForm({
          title: '',
          subject: '',
          className: '',
          categoryId: '',
          category: 'Textbook',
          author: '',
          publisher: '',
          bookNo: '',
          isbnNo: '',
          language: 'English',
          replaceExisting: false
        });
      }
      await fetchTextbooks();
      if (onRefreshContext) onRefreshContext();
    } catch (err) {
      toast.error(err.message || 'Failed to upload textbook.');
    } finally {
      setUploading(false);
      setUploadStage('');
    }
  };

  const handleReplacePdfFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !replacingTextbook) return;
    e.target.value = '';

    try {
      setReprocessingId(replacingTextbook._id);
      const fd = new FormData();
      fd.append('file', file);
      const token = getAuthToken();

      const response = await fetch(`/api/ai-paper-generator/textbooks/${replacingTextbook._id}`, {
        method: 'PUT',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd
      });
      const res = await response.json();
      if (!response.ok || !res.success) {
        throw new Error(res.message || 'Failed to replace PDF.');
      }
      toast.success('Textbook PDF replaced and chapters re-extracted!');
      await fetchTextbooks();
      if (onRefreshContext) onRefreshContext();
    } catch (err) {
      toast.error(err.message || 'Failed to replace PDF.');
    } finally {
      setReprocessingId(null);
      setReplacingTextbook(null);
    }
  };

  const handlePreviewOrDownloadPdf = async (tb, download = false) => {
    try {
      const token = getAuthToken();
      const res = await fetch(
        `/api/ai-paper-generator/textbooks/${tb._id}/file${download ? '?download=1' : ''}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        }
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || `Unable to access PDF (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      if (download) {
        const a = document.createElement('a');
        a.href = url;
        a.download = tb.fileName || `${tb.title}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } else {
        if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
        setPdfPreviewUrl(url);
        setPdfPreviewTitle(tb.title);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to open textbook PDF.');
    }
  };

  const handleDeleteTextbook = async (tb) => {
    if (
      !window.confirm(
        `Remove digital PDF and extracted chapters for "${tb.title}"? (The Library catalog book record will remain intact.)`
      )
    ) {
      return;
    }
    try {
      const res = await api.delete(`/ai-paper-generator/textbooks/${tb._id}`);
      if (res?.success) {
        toast.success('Digital textbook removed.');
        setTextbooks((prev) => prev.filter((item) => item._id !== tb._id));
        if (activeTextbook?._id === tb._id) setActiveTextbook(null);
        if (onRefreshContext) onRefreshContext();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to delete textbook.');
    }
  };

  const openChapterManager = async (tb) => {
    setActiveTextbook(tb);
    setPreviewChapter(null);
    setEditingBoundaries(false);
    setChapterSearch('');
    setChaptersLoading(true);
    try {
      const res = await api.get(`/ai-paper-generator/textbooks/${tb._id}/chapters`);
      if (res?.success && Array.isArray(res.data)) {
        setChapters(res.data);
        setBoundaryDraft(
          res.data.map((c) => ({
            chapterNumber: c.chapterNumber,
            title: c.title,
            startPage: c.startPage,
            endPage: c.endPage
          }))
        );
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load chapters.');
    } finally {
      setChaptersLoading(false);
    }
  };

  const handleLoadChapterText = async (chapterId) => {
    if (!activeTextbook) return;
    setPreviewLoading(true);
    try {
      const res = await api.get(
        `/ai-paper-generator/textbooks/${activeTextbook._id}/chapters?chapterId=${chapterId}`
      );
      if (res?.success && res.data) {
        setPreviewChapter(res.data);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load chapter text.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSaveSingleChapterText = async () => {
    if (!activeTextbook || !previewChapter) return;
    try {
      setSavingBoundaries(true);
      const res = await api.put(`/ai-paper-generator/textbooks/${activeTextbook._id}/chapters`, {
        chapterId: previewChapter._id,
        chapterNumber: previewChapter.chapterNumber,
        title: previewChapter.title,
        fullText: previewChapter.fullText
      });
      if (res?.success) {
        toast.success('Chapter text & title saved!');
        await openChapterManager(activeTextbook);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to update chapter.');
    } finally {
      setSavingBoundaries(false);
    }
  };

  const handleSaveBoundaries = async () => {
    if (!activeTextbook) return;
    if (boundaryDraft.length === 0) {
      toast.error('Add at least one chapter.');
      return;
    }
    try {
      setSavingBoundaries(true);
      const res = await api.put(`/ai-paper-generator/textbooks/${activeTextbook._id}/chapters`, {
        chapters: boundaryDraft
      });
      if (res?.success) {
        toast.success(res.message || 'Chapter boundaries updated!');
        setChapters(res.data || []);
        setEditingBoundaries(false);
        await fetchTextbooks();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to save chapter boundaries.');
    } finally {
      setSavingBoundaries(false);
    }
  };

  const handleReprocessOrOcr = async (tb, action = 'reprocess') => {
    try {
      setReprocessingId(tb._id);
      const res = await api.post(`/ai-paper-generator/textbooks/${tb._id}/chapters`, { action });
      if (res?.success) {
        toast.success(res.message || 'Processing completed!');
        await fetchTextbooks();
        if (activeTextbook?._id === tb._id) {
          await openChapterManager(res.data?.textbook || tb);
        }
        if (onRefreshContext) onRefreshContext();
      }
    } catch (err) {
      toast.error(err.message || 'Processing failed.');
      await fetchTextbooks();
    } finally {
      setReprocessingId(null);
    }
  };

  const filteredTextbooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return textbooks.filter((tb) => {
      if (filterSubject !== 'All' && tb.subject?.toLowerCase() !== filterSubject.toLowerCase()) {
        return false;
      }
      if (filterStatus !== 'All' && tb.processingStatus !== filterStatus) {
        return false;
      }
      if (!q) return true;
      return (
        tb.title?.toLowerCase().includes(q) ||
        tb.subject?.toLowerCase().includes(q) ||
        tb.className?.toLowerCase().includes(q) ||
        tb.author?.toLowerCase().includes(q) ||
        tb.publisher?.toLowerCase().includes(q) ||
        tb.bookNo?.toLowerCase().includes(q)
      );
    });
  }, [textbooks, search, filterSubject, filterStatus]);

  const filteredModalChapters = useMemo(() => {
    const q = chapterSearch.trim().toLowerCase();
    if (!q) return chapters;
    return chapters.filter(
      (c) =>
        c.title?.toLowerCase().includes(q) ||
        c.summary?.toLowerCase().includes(q) ||
        (c.keyTopics || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [chapters, chapterSearch]);

  const renderStatusBadge = (tb) => {
    const st = tb.processingStatus;
    if (st === 'Completed') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" /> Completed ({tb.chaptersCount || 0} Ch)
        </span>
      );
    }
    if (st === 'Processing') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-[#084A86] border border-sky-200">
          <Loader2 className="w-3 h-3 animate-spin" /> Processing
        </span>
      );
    }
    if (st === 'Failed') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <AlertCircle className="w-3 h-3" /> {tb.ocrRequired ? 'Scanned PDF (OCR Needed)' : 'Failed'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
        Uploaded
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <input
        ref={replaceInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handleReplacePdfFile}
      />

      {/* Upload Digital Textbook Card */}
      {allowUpload && (
        <div className="bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50/60">
            <div>
              <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-[#084A86]" />
                Upload &amp; Link Digital Textbook PDF
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Connect a searchable textbook PDF to an existing Stoofi Library Book for chapter-grounded AI paper generation.
              </p>
            </div>

            <div className="inline-flex p-1 bg-zinc-100 rounded-xl border border-zinc-200 self-start">
              <button
                type="button"
                onClick={() => setLinkMode('existing')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  linkMode === 'existing' ? 'bg-[#084A86] text-white' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                Link Existing Library Book ({libraryBooks.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setLinkMode('new');
                  setSelectedBookId('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  linkMode === 'new' ? 'bg-[#084A86] text-white' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                + New Library Textbook
              </button>
            </div>
          </div>

          <form onSubmit={handleUploadSubmit} className="p-5 space-y-4">
            {linkMode === 'existing' && (
              <div className="bg-sky-50/60 border border-sky-200/80 rounded-xl p-3.5">
                <Label className="text-xs font-bold text-zinc-800 uppercase">
                  Select Existing Library Book <span className="text-rose-500">*</span>
                </Label>
                <select
                  value={selectedBookId}
                  onChange={(e) => handleSelectLibraryBook(e.target.value)}
                  className="mt-1.5 w-full h-10 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900 focus:outline-none focus:border-[#084A86]"
                >
                  <option value="">-- Choose a Book from Stoofi Library Catalog --</option>
                  {libraryBooks.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.title} {b.subject ? `— ${b.subject}` : ''} {b.bookNo ? `(#${b.bookNo})` : ''}{' '}
                      {b.hasDigitalTextbook ? '[PDF Attached]' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-700 uppercase">
                  Book Title <span className="text-rose-500">*</span>
                </Label>
                <Input
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Physics Textbook Part-I"
                  className="h-9 text-xs bg-white border-zinc-300 text-zinc-950"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-700 uppercase">
                  Subject <span className="text-rose-500">*</span>
                </Label>
                <input
                  list="aipg-subjects-datalist"
                  value={form.subject}
                  onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                  placeholder="Select or type Subject"
                  className="w-full h-9 rounded-md border border-zinc-300 bg-white px-3 text-xs text-zinc-950 focus:outline-none focus:border-[#084A86]"
                  required
                />
                <datalist id="aipg-subjects-datalist">
                  {subjects.map((s) => (
                    <option key={s._id || s.name} value={s.name} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-700 uppercase">Class / Program</Label>
                <input
                  list="aipg-classes-datalist"
                  value={form.className}
                  onChange={(e) => setForm((p) => ({ ...p, className: e.target.value }))}
                  placeholder="Select Class / Program"
                  className="w-full h-9 rounded-md border border-zinc-300 bg-white px-3 text-xs text-zinc-950 focus:outline-none focus:border-[#084A86]"
                />
                <datalist id="aipg-classes-datalist">
                  {classes.map((c) => (
                    <option key={c.name} value={c.name} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-700 uppercase">Book Language</Label>
                <select
                  value={form.language}
                  onChange={(e) => setForm((p) => ({ ...p, language: e.target.value }))}
                  className="w-full h-9 rounded-md border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900"
                >
                  <option value="English">English</option>
                  <option value="Urdu">Urdu</option>
                  <option value="Bilingual">Bilingual (English &amp; Urdu)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-700 uppercase">Publisher / Board</Label>
                <Input
                  value={form.publisher}
                  onChange={(e) => setForm((p) => ({ ...p, publisher: e.target.value }))}
                  placeholder="e.g. Punjab Curriculum & Textbook Board"
                  className="h-9 text-xs bg-white border-zinc-300 text-zinc-950"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-700 uppercase">Author</Label>
                <Input
                  value={form.author}
                  onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))}
                  placeholder="Author name"
                  className="h-9 text-xs bg-white border-zinc-300 text-zinc-950"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-700 uppercase">Category</Label>
                <select
                  value={form.categoryId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    const catObj = bookCategories.find((c) => String(c._id) === cid);
                    setForm((p) => ({
                      ...p,
                      categoryId: cid,
                      category: catObj?.name || 'Textbook'
                    }));
                  }}
                  className="w-full h-9 rounded-md border border-zinc-300 bg-white px-3 text-xs text-zinc-900"
                >
                  <option value="">Textbook (Default)</option>
                  {bookCategories.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-700 uppercase">
                  Textbook PDF (Max {maxPdfMb} MB) <span className="text-rose-500">*</span>
                </Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-zinc-700 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#084A86]/10 file:text-[#084A86] hover:file:bg-[#084A86]/20 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-100">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.replaceExisting}
                  onChange={(e) => setForm((p) => ({ ...p, replaceExisting: e.target.checked }))}
                  className="rounded border-zinc-300 text-[#084A86]"
                />
                Replace existing digital PDF if already linked to this book
              </label>

              <div className="flex items-center gap-3">
                {pdfFile && (
                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    {pdfFile.name} ({formatBytes(pdfFile.size)})
                  </span>
                )}
                <Button
                  type="submit"
                  disabled={uploading}
                  style={{ backgroundColor: '#084A86' }}
                  className="text-white text-xs font-bold px-5 h-9 rounded-xl cursor-pointer"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Processing PDF...
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
                      Upload &amp; Extract Chapters
                    </>
                  )}
                </Button>
              </div>
            </div>

            {uploading && uploadStage && (
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 flex items-center gap-2.5 text-xs font-semibold text-[#084A86]">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{uploadStage}</span>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Digital Textbooks Directory */}
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-zinc-950 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#009966]" />
              Digital Textbooks Catalog ({filteredTextbooks.length})
            </h3>
            <p className="text-xs text-zinc-500">
              Storage Engine: <strong>{academicContext?.storageStatus?.providerLabel || 'Persistent Storage'}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, subject, ISBN..."
                className="w-full pl-8 pr-3 h-9 rounded-xl border border-zinc-200 bg-zinc-50 text-xs text-zinc-900 focus:outline-none focus:border-[#084A86]"
              />
            </div>

            <select
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              className="h-9 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-800"
            >
              <option value="All">All Subjects</option>
              {Array.from(new Set(textbooks.map((t) => t.subject).filter(Boolean))).map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-9 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-800"
            >
              <option value="All">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="Processing">Processing</option>
              <option value="Failed">Failed / OCR Needed</option>
            </select>

            <Button
              type="button"
              variant="outline"
              onClick={fetchTextbooks}
              className="h-9 px-3 rounded-xl text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-xs font-semibold text-zinc-500 flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#084A86]" />
            Loading digital textbooks...
          </div>
        ) : filteredTextbooks.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <BookOpen className="w-10 h-10 text-zinc-300 mx-auto" />
            <h4 className="text-sm font-bold text-zinc-800">No Digital Textbooks Found</h4>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Upload a textbook PDF above and link it to any Stoofi Library Book to automatically extract chapters for AI exam generation.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-600 uppercase">
                  <th className="py-3 px-4">Textbook &amp; Metadata</th>
                  <th className="py-3 px-4">Subject &amp; Class</th>
                  <th className="py-3 px-4">Pages &amp; File</th>
                  <th className="py-3 px-4">Extraction Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs">
                {filteredTextbooks.map((tb) => {
                  const isBusy = reprocessingId === tb._id;
                  return (
                    <tr key={tb._id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-zinc-950">{tb.title}</div>
                        <div className="text-[11px] text-zinc-500 mt-0.5">
                          {[tb.publisher, tb.author, tb.bookNo ? `#${tb.bookNo}` : ''].filter(Boolean).join(' • ') ||
                            'Linked Library Record'}
                        </div>
                        {tb.processingError && (
                          <div className="text-[11px] text-rose-600 font-medium mt-1 max-w-md">
                            {tb.processingError}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#084A86]">{tb.subject}</div>
                        <div className="text-[11px] text-zinc-500">{tb.className || 'All Classes'}</div>
                      </td>

                      <td className="py-3.5 px-4 text-zinc-600">
                        <div className="font-semibold text-zinc-800">{tb.totalPages || 0} Pages</div>
                        <div className="text-[11px] text-zinc-500">{formatBytes(tb.fileSizeBytes)}</div>
                      </td>

                      <td className="py-3.5 px-4">{renderStatusBadge(tb)}</td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openChapterManager(tb)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-bold text-[11px] cursor-pointer"
                            title="Preview & Edit Chapters"
                          >
                            <Layers className="w-3.5 h-3.5 text-[#084A86]" />
                            Chapters ({tb.chaptersCount || 0})
                          </button>

                          {tb.processingStatus === 'Completed' && onSelectTextbookForPaper && (
                            <button
                              type="button"
                              onClick={() => onSelectTextbookForPaper(tb)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                              title="Generate AI Paper from this textbook"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              Use
                            </button>
                          )}

                          {tb.ocrRequired && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleReprocessOrOcr(tb, 'ocr')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[11px] cursor-pointer"
                              title="Run AI Vision OCR on Scanned PDF"
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanText className="w-3.5 h-3.5" />}
                              Run OCR
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handlePreviewOrDownloadPdf(tb, false)}
                            className="p-1.5 rounded-lg text-zinc-600 hover:text-[#084A86] hover:bg-sky-50 cursor-pointer"
                            title="Preview PDF"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handlePreviewOrDownloadPdf(tb, true)}
                            className="p-1.5 rounded-lg text-zinc-600 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            title="Download PDF"
                          >
                            <Download className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setReplacingTextbook(tb);
                              replaceInputRef.current?.click();
                            }}
                            className="p-1.5 rounded-lg text-zinc-600 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                            title="Replace Textbook PDF"
                          >
                            <UploadCloud className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteTextbook(tb)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Remove Digital PDF"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Chapter Detection, Search & Manual Boundary Editor Modal */}
      {activeTextbook && (
        <div className="fixed inset-0 z-[9999] bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white border border-zinc-200 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3 bg-zinc-50">
              <div>
                <h3 className="text-base font-bold text-zinc-950">
                  {activeTextbook.title} — Chapters &amp; Text Boundaries
                </h3>
                <p className="text-xs text-zinc-500">
                  {activeTextbook.subject} • {activeTextbook.totalPages || 0} Pages • Preview extracted text or manually adjust chapter titles &amp; page ranges.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingBoundaries(!editingBoundaries)}
                  className="h-8 px-3 text-xs font-bold rounded-xl cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 mr-1" />
                  {editingBoundaries ? 'Back to Preview' : 'Edit Chapter Boundaries'}
                </Button>
                <button
                  type="button"
                  onClick={() => setActiveTextbook(null)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/60 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {chaptersLoading ? (
                <div className="py-16 text-center text-xs text-zinc-500 font-semibold">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#084A86]" />
                  Loading extracted chapters...
                </div>
              ) : editingBoundaries ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-zinc-600">
                      Adjust chapter titles and start/end page numbers (1 to {activeTextbook.totalPages || 1}). Saving automatically re-slices the PDF pages and updates chapter text chunks in MongoDB.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setBoundaryDraft((prev) => [
                          ...prev,
                          {
                            chapterNumber: prev.length + 1,
                            title: `Chapter ${prev.length + 1}`,
                            startPage: prev[prev.length - 1]?.endPage || 1,
                            endPage: activeTextbook.totalPages || 1
                          }
                        ])
                      }
                      className="h-8 text-xs font-bold rounded-xl cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" /> Add Chapter Row
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {boundaryDraft.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2.5 items-center bg-zinc-50 p-2.5 rounded-xl border border-zinc-200"
                      >
                        <div className="col-span-2 sm:col-span-1">
                          <label className="text-[10px] font-bold text-zinc-500 uppercase">Ch #</label>
                          <Input
                            type="number"
                            min={1}
                            value={row.chapterNumber}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 1;
                              setBoundaryDraft((p) =>
                                p.map((r, i) => (i === idx ? { ...r, chapterNumber: val } : r))
                              );
                            }}
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                        <div className="col-span-10 sm:col-span-6">
                          <label className="text-[10px] font-bold text-zinc-500 uppercase">Chapter Title</label>
                          <Input
                            value={row.title}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBoundaryDraft((p) =>
                                p.map((r, i) => (i === idx ? { ...r, title: val } : r))
                              );
                            }}
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                        <div className="col-span-5 sm:col-span-2">
                          <label className="text-[10px] font-bold text-zinc-500 uppercase">Start Page</label>
                          <Input
                            type="number"
                            min={1}
                            value={row.startPage}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 1;
                              setBoundaryDraft((p) =>
                                p.map((r, i) => (i === idx ? { ...r, startPage: val } : r))
                              );
                            }}
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                        <div className="col-span-5 sm:col-span-2">
                          <label className="text-[10px] font-bold text-zinc-500 uppercase">End Page</label>
                          <Input
                            type="number"
                            min={1}
                            value={row.endPage}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 1;
                              setBoundaryDraft((p) =>
                                p.map((r, i) => (i === idx ? { ...r, endPage: val } : r))
                              );
                            }}
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-1 flex justify-end pt-4">
                          <button
                            type="button"
                            onClick={() =>
                              setBoundaryDraft((p) => p.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditingBoundaries(false)}
                      className="h-9 text-xs font-bold rounded-xl cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      disabled={savingBoundaries}
                      onClick={handleSaveBoundaries}
                      style={{ backgroundColor: '#084A86' }}
                      className="h-9 text-xs font-bold text-white rounded-xl cursor-pointer"
                    >
                      {savingBoundaries ? 'Re-slicing PDF & Saving...' : 'Save Chapter Boundaries'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5 space-y-3">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        type="text"
                        value={chapterSearch}
                        onChange={(e) => setChapterSearch(e.target.value)}
                        placeholder="Filter chapters or topics..."
                        className="w-full pl-8 pr-3 h-9 rounded-xl border border-zinc-200 bg-zinc-50 text-xs"
                      />
                    </div>

                    {filteredModalChapters.length === 0 ? (
                      <div className="p-6 text-center bg-zinc-50 rounded-xl border border-zinc-200 text-xs text-zinc-500 space-y-2">
                        <p>No extracted chapters available.</p>
                        {activeTextbook.ocrRequired && (
                          <Button
                            type="button"
                            onClick={() => handleReprocessOrOcr(activeTextbook, 'ocr')}
                            className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold h-8 rounded-lg cursor-pointer"
                          >
                            <ScanText className="w-3.5 h-3.5 mr-1.5" /> Run AI Vision OCR
                          </Button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[58vh] overflow-y-auto pr-1">
                        {filteredModalChapters.map((ch) => (
                          <div
                            key={ch._id}
                            onClick={() => handleLoadChapterText(ch._id)}
                            className={`p-3 rounded-xl border transition-all cursor-pointer ${
                              previewChapter?._id === ch._id
                                ? 'border-[#084A86] bg-sky-50/70'
                                : 'border-zinc-200 hover:border-zinc-300 bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-zinc-950">
                                Ch {ch.chapterNumber}: {ch.title}
                              </span>
                              <span className="text-[10px] font-bold text-[#084A86] bg-sky-100 px-2 py-0.5 rounded-full shrink-0">
                                Pp. {ch.startPage}–{ch.endPage}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-500 mt-1 line-clamp-2">
                              {ch.summary || 'Click to inspect & edit extracted chapter text.'}
                            </div>
                            <div className="text-[10px] text-zinc-400 mt-1">
                              {(ch.wordCount || 0).toLocaleString()} words
                              {ch.isManuallyEdited ? ' • Manually Refined' : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-7 bg-zinc-50 border border-zinc-200 rounded-xl p-4 flex flex-col min-h-[340px]">
                    {previewLoading ? (
                      <div className="m-auto text-xs text-zinc-500 font-semibold flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-[#084A86]" />
                        Loading chapter text...
                      </div>
                    ) : previewChapter ? (
                      <div className="space-y-3 flex-1 flex flex-col">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <Input
                            value={previewChapter.title}
                            onChange={(e) =>
                              setPreviewChapter((p) => ({ ...p, title: e.target.value }))
                            }
                            className="h-8 text-xs font-bold bg-white"
                          />
                          <Button
                            type="button"
                            disabled={savingBoundaries}
                            onClick={handleSaveSingleChapterText}
                            style={{ backgroundColor: '#009966' }}
                            className="h-8 px-3 text-xs font-bold text-white rounded-lg shrink-0 cursor-pointer"
                          >
                            {savingBoundaries ? 'Saving...' : 'Save Chapter Edits'}
                          </Button>
                        </div>

                        {Array.isArray(previewChapter.keyTopics) && previewChapter.keyTopics.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {previewChapter.keyTopics.map((t, i) => (
                              <span
                                key={i}
                                className="text-[10px] font-semibold bg-white border border-zinc-200 text-zinc-700 px-2 py-0.5 rounded-md"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}

                        <textarea
                          value={previewChapter.fullText || ''}
                          onChange={(e) =>
                            setPreviewChapter((p) => ({ ...p, fullText: e.target.value }))
                          }
                          rows={14}
                          className="w-full flex-1 rounded-xl border border-zinc-200 bg-white p-3 text-xs text-zinc-800 font-mono leading-relaxed focus:outline-none focus:border-[#084A86]"
                        />
                      </div>
                    ) : (
                      <div className="m-auto text-center text-xs text-zinc-500 max-w-xs space-y-1.5">
                        <FileText className="w-8 h-8 text-zinc-300 mx-auto" />
                        <div className="font-bold text-zinc-700">Chapter Content Preview</div>
                        <p>Select any chapter on the left to inspect or manually refine its extracted textbook content.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Authenticated PDF Preview Modal */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-[9999] bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
              <span className="text-sm font-bold text-zinc-900 truncate">{pdfPreviewTitle} — PDF Preview</span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(pdfPreviewUrl);
                  setPdfPreviewUrl('');
                }}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <iframe
              src={pdfPreviewUrl}
              title="Textbook PDF Preview"
              className="w-full flex-1 border-0"
            />
          </div>
        </div>
      )}
    </div>
  );
}
