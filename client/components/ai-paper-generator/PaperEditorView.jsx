'use client';

import React, { useState, useMemo } from 'react';
import {
  Save,
  CheckCircle2,
  Download,
  Printer,
  KeyRound,
  Sparkles,
  RefreshCw,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  Eye,
  Edit3,
  ShieldCheck,
  AlertTriangle,
  Loader2,
  BookOpen
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  downloadExamPaperPdf,
  downloadAnswerKeyPdf,
  buildPrintablePaperHtml,
  openPrintWindow
} from '@/lib/examPaperPdf';

const QUESTION_TYPE_OPTIONS = [
  { value: 'MCQ', label: 'MCQ (4 Options)' },
  { value: 'SHORT', label: 'Short Question' },
  { value: 'LONG', label: 'Long Question' },
  { value: 'VERY_SHORT', label: 'Very Short Question' },
  { value: 'TRUE_FALSE', label: 'True / False' },
  { value: 'FILL_BLANKS', label: 'Fill in the Blanks' },
  { value: 'DEFINITIONS', label: 'Definition' },
  { value: 'NUMERICAL', label: 'Numerical Question' },
  { value: 'CUSTOM', label: 'Custom Question' }
];

function renumberSections(sections = []) {
  let num = 1;
  return sections.map((sec, sIdx) => {
    const questions = (sec.questions || []).map((q) => ({
      ...q,
      questionNumber: num++
    }));
    const totalSectionMarks =
      Math.round(questions.reduce((s, q) => s + (Number(q.marks) || 0), 0) * 100) / 100;
    return {
      ...sec,
      order: sIdx + 1,
      totalSectionMarks,
      questions
    };
  });
}

export default function PaperEditorView({
  initialPaper,
  initialAnswerKey,
  institution,
  moduleSettings,
  onBack,
  onPaperUpdated
}) {
  const [paper, setPaper] = useState(() => ({
    ...initialPaper,
    sections: renumberSections(initialPaper?.sections || [])
  }));

  const [answerMap, setAnswerMap] = useState(() => {
    const map = {};
    for (const entry of initialAnswerKey?.entries || []) {
      map[entry.questionId] = { ...entry };
    }
    return map;
  });

  const [viewTab, setViewTab] = useState('split'); // 'editor' | 'preview' | 'split' | 'answerKey'
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [regeneratingKey, setRegeneratingKey] = useState('');

  const showCitations = moduleSettings?.showSourceCitationsInEditor !== false;
  const showAnswerLines = moduleSettings?.showAnswerLinesInPdf !== false;

  const liveTotalMarks = useMemo(() => {
    const sum = (paper.sections || []).reduce(
      (acc, sec) => acc + (sec.questions || []).reduce((s, q) => s + (Number(q.marks) || 0), 0),
      0
    );
    return Math.round(sum * 100) / 100;
  }, [paper.sections]);

  const totalQuestionsCount = useMemo(
    () => (paper.sections || []).reduce((acc, sec) => acc + (sec.questions?.length || 0), 0),
    [paper.sections]
  );

  const buildAnswerEntriesPayload = (sectionsList = paper.sections, currentMap = answerMap) => {
    const list = [];
    for (const sec of sectionsList) {
      for (const q of sec.questions || []) {
        const existing = currentMap[q.questionId] || {};
        list.push({
          questionId: q.questionId,
          sectionId: sec.sectionId,
          sectionTitle: sec.title,
          questionNumber: q.questionNumber,
          questionType: q.questionType,
          marks: Number(q.marks) || 1,
          correctOption:
            q.questionType === 'MCQ'
              ? existing.correctOption || 'A'
              : q.questionType === 'TRUE_FALSE'
                ? existing.correctOption || 'True'
                : '',
          answerText: existing.answerText || '',
          markingGuidance: existing.markingGuidance || '',
          sourceChapterTitle: q.sourceChapterTitle || '',
          sourcePage: q.sourcePage || null
        });
      }
    }
    return list;
  };

  const updateSections = (updaterFn) => {
    setPaper((prev) => {
      const nextSections = renumberSections(updaterFn(prev.sections || []));
      const nextTotal =
        Math.round(
          nextSections.reduce(
            (acc, s) => acc + (s.questions || []).reduce((sum, q) => sum + (Number(q.marks) || 0), 0),
            0
          ) * 100
        ) / 100;
      return {
        ...prev,
        sections: nextSections,
        totalMarks: nextTotal
      };
    });
    setDirty(true);
  };

  const updateAnswerField = (questionId, field, value) => {
    setAnswerMap((prev) => ({
      ...prev,
      [questionId]: {
        ...(prev[questionId] || {}),
        questionId,
        [field]: value
      }
    }));
    setDirty(true);
  };

  const handleSavePaper = async (nextStatus = null, approveAndFinalize = false) => {
    try {
      setSaving(true);
      const payload = {
        paperTitle: paper.paperTitle,
        academicSession: paper.academicSession,
        className: paper.className,
        section: paper.section,
        subject: paper.subject,
        examType: paper.examType,
        examDate: paper.examDate,
        duration: paper.duration,
        generalInstructions: paper.generalInstructions,
        sections: paper.sections,
        answerKeyEntries: buildAnswerEntriesPayload(paper.sections, answerMap),
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(approveAndFinalize ? { approveAndFinalize: true } : {})
      };

      const res = await api.put(`/ai-paper-generator/papers/${paper._id}`, payload);
      if (res?.success && res.data?.paper) {
        const updatedPaper = {
          ...res.data.paper,
          sections: renumberSections(res.data.paper.sections || [])
        };
        setPaper(updatedPaper);
        if (res.data.answerKey?.entries) {
          const nextMap = {};
          for (const e of res.data.answerKey.entries) {
            nextMap[e.questionId] = e;
          }
          setAnswerMap(nextMap);
        }
        setDirty(false);
        toast.success(res.message || 'Paper saved successfully!');
        if (onPaperUpdated) onPaperUpdated(updatedPaper, res.data.answerKey);
        return { paper: updatedPaper, answerKey: res.data.answerKey };
      }
      return null;
    } catch (err) {
      toast.error(err.message || 'Failed to save paper.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleAddQuestion = (sIdx) => {
    const targetSec = paper.sections[sIdx];
    const qType = targetSec?.questionType || 'SHORT';
    const newId = `q_manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const defaultMarks = Number(targetSec?.marksPerQuestion) || 2;

    updateSections((secs) =>
      secs.map((sec, idx) => {
        if (idx !== sIdx) return sec;
        return {
          ...sec,
          questions: [
            ...(sec.questions || []),
            {
              questionId: newId,
              questionNumber: (sec.questions?.length || 0) + 1,
              questionType: qType,
              prompt: 'Enter your question text here...',
              marks: defaultMarks,
              difficulty: paper.difficulty === 'Mixed' ? 'Medium' : paper.difficulty || 'Medium',
              options:
                qType === 'MCQ'
                  ? [
                      { label: 'A', text: 'Option A' },
                      { label: 'B', text: 'Option B' },
                      { label: 'C', text: 'Option C' },
                      { label: 'D', text: 'Option D' }
                    ]
                  : [],
              answerLines: qType === 'MCQ' ? 0 : qType === 'LONG' ? 10 : 4,
              sourceChapterTitle: 'Teacher Authored',
              sourcePage: null
            }
          ]
        };
      })
    );

    updateAnswerField(newId, 'correctOption', qType === 'MCQ' ? 'A' : qType === 'TRUE_FALSE' ? 'True' : '');
  };

  const handleAddSection = () => {
    const nextLetter = String.fromCharCode(65 + (paper.sections?.length || 0));
    const secId = `sec_manual_${Date.now()}`;
    const qId = `q_manual_${Date.now()}`;
    updateSections((secs) => [
      ...secs,
      {
        sectionId: secId,
        title: `Section ${nextLetter} — Short Questions`,
        instruction: 'Answer the following questions clearly.',
        questionType: 'SHORT',
        marksPerQuestion: 2,
        totalSectionMarks: 2,
        order: secs.length + 1,
        questions: [
          {
            questionId: qId,
            questionNumber: 1,
            questionType: 'SHORT',
            prompt: 'Write a new question here...',
            marks: 2,
            difficulty: 'Medium',
            options: [],
            answerLines: 4,
            sourceChapterTitle: 'Teacher Authored',
            sourcePage: null
          }
        ]
      }
    ]);
  };

  const handleDeleteQuestion = (sIdx, qIdx) => {
    const sec = paper.sections[sIdx];
    if ((sec.questions?.length || 0) <= 1 && (paper.sections?.length || 0) <= 1) {
      toast.error('A paper must contain at least one question.');
      return;
    }
    if ((sec.questions?.length || 0) <= 1) {
      if (!window.confirm(`Deleting the last question in "${sec.title}" will remove this section. Continue?`)) {
        return;
      }
      updateSections((secs) => secs.filter((_, idx) => idx !== sIdx));
      return;
    }
    updateSections((secs) =>
      secs.map((s, idx) =>
        idx === sIdx ? { ...s, questions: s.questions.filter((_, qi) => qi !== qIdx) } : s
      )
    );
  };

  const handleMoveQuestion = (sIdx, qIdx, direction) => {
    updateSections((secs) =>
      secs.map((sec, idx) => {
        if (idx !== sIdx) return sec;
        const list = [...(sec.questions || [])];
        const targetIdx = qIdx + direction;
        if (targetIdx < 0 || targetIdx >= list.length) return sec;
        const [moved] = list.splice(qIdx, 1);
        list.splice(targetIdx, 0, moved);
        return { ...sec, questions: list };
      })
    );
  };

  const handleRegenerate = async (scope, sectionId, questionId = null) => {
    if (dirty) {
      await handleSavePaper();
    }
    const busyKey = scope === 'question' ? questionId : sectionId;
    try {
      setRegeneratingKey(busyKey);
      const res = await api.post(
        `/ai-paper-generator/papers/${paper._id}/regenerate`,
        {
          scope,
          sectionId,
          questionId
        },
        { timeout: 90000 }
      );
      if (res?.success && res.data?.paper) {
        const updated = {
          ...res.data.paper,
          sections: renumberSections(res.data.paper.sections || [])
        };
        setPaper(updated);
        if (res.data.answerKey?.entries) {
          const nextMap = {};
          for (const e of res.data.answerKey.entries) {
            nextMap[e.questionId] = e;
          }
          setAnswerMap(nextMap);
        }
        setDirty(false);
        toast.success(res.message || 'Regenerated with Gemini AI!');
        if (onPaperUpdated) onPaperUpdated(updated, res.data.answerKey);
      }
    } catch (err) {
      toast.error(err.message || 'AI regeneration failed.');
    } finally {
      setRegeneratingKey('');
    }
  };

  const ensureApprovedBeforeExport = async () => {
    if (paper.status === 'Draft') {
      const ok = window.confirm(
        'Teacher approval is required before final PDF export. Approve this paper now and generate the PDF?'
      );
      if (!ok) return null;
      const saved = await handleSavePaper('Approved');
      return saved?.paper || null;
    }
    if (dirty) {
      const saved = await handleSavePaper();
      return saved?.paper || paper;
    }
    return paper;
  };

  const handleDownloadStudentPdf = async () => {
    const activePaper = await ensureApprovedBeforeExport();
    if (!activePaper) return;
    downloadExamPaperPdf({
      paper: activePaper,
      institution,
      showAnswerLines
    });
    api.post('/ai-paper-generator/history', {
      paperId: activePaper._id,
      action: 'EXPORTED_PAPER_PDF'
    }).catch(() => null);
    toast.success('Official Examination Paper PDF downloaded (Answer Key excluded).');
  };

  const handlePrintStudentPaper = async () => {
    const activePaper = await ensureApprovedBeforeExport();
    if (!activePaper) return;
    const html = buildPrintablePaperHtml({
      paper: activePaper,
      institution,
      isAnswerKey: false,
      showAnswerLines
    });
    openPrintWindow(html);
  };

  const handleDownloadAnswerKey = async () => {
    let currentPaper = paper;
    if (dirty) {
      const saved = await handleSavePaper();
      if (saved?.paper) currentPaper = saved.paper;
    }
    const answerKeyObj = {
      entries: buildAnswerEntriesPayload(currentPaper.sections, answerMap)
    };
    downloadAnswerKeyPdf({
      paper: currentPaper,
      answerKey: answerKeyObj,
      institution
    });
    api.post('/ai-paper-generator/history', {
      paperId: currentPaper._id,
      action: 'EXPORTED_ANSWER_KEY_PDF'
    }).catch(() => null);
    toast.success('Separate Confidential Answer Key PDF downloaded.');
  };

  const statusBadgeColor =
    paper.status === 'Finalized'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : paper.status === 'Approved'
        ? 'bg-sky-100 text-[#084A86] border-sky-300'
        : 'bg-amber-100 text-amber-800 border-amber-300';

  return (
    <div className="space-y-5">
      {/* Sticky Top Action & Approval Bar */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {onBack && (
            <Button
              type="button"
              variant="outline"
              onClick={onBack}
              className="h-9 px-3 rounded-xl text-xs font-bold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back
            </Button>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-zinc-950">{paper.paperTitle}</h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusBadgeColor}`}>
                {paper.status}
              </span>
              {dirty && (
                <span className="text-[11px] font-bold text-amber-600">• Unsaved changes</span>
              )}
            </div>
            <p className="text-xs text-zinc-500">
              {paper.subject} • {paper.className}
              {paper.section ? ` (${paper.section})` : ''} •{' '}
              <strong className="text-zinc-900">{totalQuestionsCount} Questions</strong> •{' '}
              <strong className="text-[#084A86]">Total Marks: {liveTotalMarks}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Switcher */}
          <div className="inline-flex p-1 bg-zinc-100 rounded-xl border border-zinc-200">
            {[
              { id: 'editor', label: 'Editor', icon: Edit3 },
              { id: 'split', label: 'Split View', icon: BookOpen },
              { id: 'preview', label: 'Live Preview', icon: Eye },
              { id: 'answerKey', label: 'Answer Key', icon: KeyRound }
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setViewTab(t.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    viewTab === t.id ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => handleSavePaper()}
            className="h-9 px-3.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1" />}
            Save Draft
          </Button>

          {paper.status === 'Draft' && (
            <Button
              type="button"
              disabled={saving}
              onClick={() => handleSavePaper('Approved')}
              style={{ backgroundColor: '#009966' }}
              className="h-9 px-3.5 rounded-xl text-xs font-bold text-white cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
              Approve Paper
            </Button>
          )}

          {paper.status !== 'Finalized' && (
            <Button
              type="button"
              disabled={saving}
              onClick={() => handleSavePaper('Finalized', true)}
              style={{ backgroundColor: '#084A86' }}
              className="h-9 px-3.5 rounded-xl text-xs font-bold text-white cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 mr-1" />
              Finalize Paper
            </Button>
          )}

          <Button
            type="button"
            onClick={handleDownloadStudentPdf}
            className="h-9 px-3.5 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 mr-1" />
            Download PDF
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handlePrintStudentPaper}
            className="h-9 px-3 rounded-xl text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 mr-1" />
            Print
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadAnswerKey}
            className="h-9 px-3.5 rounded-xl text-xs font-bold border-emerald-300 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 mr-1" />
            Answer Key PDF
          </Button>
        </div>
      </div>

      {/* Warnings Banner if AI flagged concise textbook content */}
      {Array.isArray(paper.warnings) && paper.warnings.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Textbook Coverage Advisory</div>
            {paper.warnings.map((w, idx) => (
              <p key={idx}>{w}</p>
            ))}
          </div>
        </div>
      )}

      {/* Confidential Separate Answer Key Tab */}
      {viewTab === 'answerKey' && (
        <div className="bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden">
          <div
            className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{ backgroundColor: '#065f46', color: '#ffffff' }}
          >
            <div>
              <div
                className="text-[10px] font-bold uppercase tracking-widest"
                style={{ color: '#a7f3d0' }}
              >
                Confidential — Never Included in Student Exam Paper
              </div>
              <h3 className="text-base font-bold" style={{ color: '#ffffff' }}>
                Official Answer Key &amp; Marking Rubric — {paper.paperTitle} ({liveTotalMarks} Marks)
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={handleDownloadAnswerKey}
                className="h-8 px-3 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 mr-1" /> Download Answer Key PDF
              </Button>
              <Button
                type="button"
                onClick={() =>
                  openPrintWindow(
                    buildPrintablePaperHtml({
                      paper,
                      answerKey: { entries: buildAnswerEntriesPayload(paper.sections, answerMap) },
                      institution,
                      isAnswerKey: true
                    })
                  )
                }
                className="h-8 px-3 text-xs font-bold bg-white/15 hover:bg-white/25 text-white rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 mr-1" /> Print Key
              </Button>
            </div>
          </div>

          <div className="p-5 space-y-5">
            {(paper.sections || []).map((sec) => (
              <div key={sec.sectionId} className="space-y-3">
                <div className="px-3.5 py-2 rounded-xl bg-zinc-100 border border-zinc-200 flex items-center justify-between text-xs font-bold text-zinc-900">
                  <span>{sec.title}</span>
                  <span className="text-[#084A86]">{sec.totalSectionMarks} Marks</span>
                </div>

                <div className="space-y-2.5">
                  {(sec.questions || []).map((q) => {
                    const ans = answerMap[q.questionId] || {};
                    return (
                      <div
                        key={q.questionId}
                        className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/50 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3 text-xs">
                          <div className="font-bold text-zinc-950">
                            Q{q.questionNumber}. {q.prompt}
                          </div>
                          <span className="px-2 py-0.5 rounded bg-sky-100 text-[#084A86] font-bold shrink-0">
                            {q.marks} Marks
                          </span>
                        </div>

                        {q.questionType === 'MCQ' && (
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-zinc-700">Correct Option:</span>
                            {['A', 'B', 'C', 'D'].map((optLbl) => (
                              <button
                                key={optLbl}
                                type="button"
                                onClick={() => updateAnswerField(q.questionId, 'correctOption', optLbl)}
                                className={`px-3 py-1 rounded-lg font-bold border cursor-pointer ${
                                  (ans.correctOption || 'A') === optLbl
                                    ? 'bg-emerald-600 text-white border-emerald-700'
                                    : 'bg-white text-zinc-700 border-zinc-300'
                                }`}
                              >
                                {optLbl}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] font-bold text-zinc-600">
                              Suggested Model Answer
                            </label>
                            <textarea
                              rows={2}
                              value={ans.answerText || ''}
                              onChange={(e) =>
                                updateAnswerField(q.questionId, 'answerText', e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white p-2 text-xs text-zinc-900"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-zinc-600">
                              Marking Guidance / Rubric
                            </label>
                            <textarea
                              rows={2}
                              value={ans.markingGuidance || ''}
                              onChange={(e) =>
                                updateAnswerField(q.questionId, 'markingGuidance', e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white p-2 text-xs text-zinc-900"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Editor & Live A4 Preview Grid */}
      {viewTab !== 'answerKey' && (
        <div
          className={`grid gap-6 ${
            viewTab === 'split' ? 'grid-cols-1 xl:grid-cols-12' : 'grid-cols-1'
          }`}
        >
          {/* LEFT: Interactive Paper Editor */}
          {(viewTab === 'editor' || viewTab === 'split') && (
            <div className={viewTab === 'split' ? 'xl:col-span-7 space-y-5' : 'space-y-5'}>
              {/* Paper Header Details Editor */}
              <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-3 shadow-xs">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Paper Header &amp; Metadata
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-zinc-700">Paper Title</label>
                    <Input
                      value={paper.paperTitle || ''}
                      onChange={(e) => {
                        setPaper((p) => ({ ...p, paperTitle: e.target.value }));
                        setDirty(true);
                      }}
                      className="h-8 text-xs mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-zinc-700">Duration</label>
                    <Input
                      value={paper.duration || ''}
                      onChange={(e) => {
                        setPaper((p) => ({ ...p, duration: e.target.value }));
                        setDirty(true);
                      }}
                      className="h-8 text-xs mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-zinc-700">Exam Date</label>
                    <Input
                      type="date"
                      value={paper.examDate || ''}
                      onChange={(e) => {
                        setPaper((p) => ({ ...p, examDate: e.target.value }));
                        setDirty(true);
                      }}
                      className="h-8 text-xs mt-1 bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Sections & Questions Editor */}
              {(paper.sections || []).map((sec, sIdx) => {
                const isSecRegen = regeneratingKey === sec.sectionId;
                return (
                  <div
                    key={sec.sectionId}
                    className="bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden"
                  >
                    <div className="p-4 bg-zinc-50 border-b border-zinc-200 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <Input
                          value={sec.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateSections((secs) =>
                              secs.map((s, idx) => (idx === sIdx ? { ...s, title: val } : s))
                            );
                          }}
                          className="h-8 text-xs font-bold bg-white sm:max-w-md"
                        />

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-bold text-[#084A86] bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-lg">
                            Subtotal: {sec.totalSectionMarks} Marks
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={Boolean(regeneratingKey)}
                            onClick={() => handleRegenerate('section', sec.sectionId)}
                            className="h-8 px-2.5 text-[11px] font-bold rounded-lg cursor-pointer"
                            title="Regenerate entire section with Gemini AI"
                          >
                            {isSecRegen ? (
                              <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5 mr-1 text-[#084A86]" />
                            )}
                            Regenerate Section
                          </Button>
                        </div>
                      </div>

                      <Input
                        value={sec.instruction || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateSections((secs) =>
                            secs.map((s, idx) => (idx === sIdx ? { ...s, instruction: val } : s))
                          );
                        }}
                        placeholder="Section instruction for students..."
                        className="h-8 text-xs bg-white text-zinc-600"
                      />
                    </div>

                    <div className="p-4 space-y-4">
                      {(sec.questions || []).map((q, qIdx) => {
                        const ans = answerMap[q.questionId] || {};
                        const isQRegen = regeneratingKey === q.questionId;

                        return (
                          <div
                            key={q.questionId}
                            className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/40 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className="px-2 py-0.5 rounded-md text-xs font-bold"
                                  style={{ backgroundColor: '#084A86', color: '#ffffff' }}
                                >
                                  Q{q.questionNumber}
                                </span>

                                <select
                                  value={q.questionType}
                                  onChange={(e) => {
                                    const nextType = e.target.value;
                                    updateSections((secs) =>
                                      secs.map((s, si) =>
                                        si === sIdx
                                          ? {
                                              ...s,
                                              questions: s.questions.map((item, qi) =>
                                                qi === qIdx
                                                  ? {
                                                      ...item,
                                                      questionType: nextType,
                                                      options:
                                                        nextType === 'MCQ' &&
                                                        (!item.options || item.options.length === 0)
                                                          ? [
                                                              { label: 'A', text: 'Option A' },
                                                              { label: 'B', text: 'Option B' },
                                                              { label: 'C', text: 'Option C' },
                                                              { label: 'D', text: 'Option D' }
                                                            ]
                                                          : nextType === 'MCQ'
                                                            ? item.options
                                                            : []
                                                    }
                                                  : item
                                              )
                                            }
                                          : s
                                      )
                                    );
                                  }}
                                  className="h-7 rounded-lg border border-zinc-300 bg-white px-2 text-[11px] font-bold text-zinc-700"
                                >
                                  {QUESTION_TYPE_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>

                                {showCitations && q.sourceChapterTitle && (
                                  <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                                    {q.sourceChapterTitle}
                                    {q.sourcePage ? ` • p.${q.sourcePage}` : ''}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <label className="text-[11px] font-bold text-zinc-600">Marks:</label>
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0.5"
                                  max="100"
                                  value={q.marks}
                                  onChange={(e) => {
                                    const val = Math.max(0.5, Number(e.target.value) || 0.5);
                                    updateSections((secs) =>
                                      secs.map((s, si) =>
                                        si === sIdx
                                          ? {
                                              ...s,
                                              questions: s.questions.map((item, qi) =>
                                                qi === qIdx ? { ...item, marks: val } : item
                                              )
                                            }
                                          : s
                                      )
                                    );
                                  }}
                                  className="w-16 h-7 rounded-lg border border-zinc-300 bg-white px-2 text-xs font-bold text-center"
                                />

                                <button
                                  type="button"
                                  disabled={qIdx === 0}
                                  onClick={() => handleMoveQuestion(sIdx, qIdx, -1)}
                                  className="p-1 rounded hover:bg-zinc-200 text-zinc-600 disabled:opacity-30 cursor-pointer"
                                  title="Move Up"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={qIdx === sec.questions.length - 1}
                                  onClick={() => handleMoveQuestion(sIdx, qIdx, 1)}
                                  className="p-1 rounded hover:bg-zinc-200 text-zinc-600 disabled:opacity-30 cursor-pointer"
                                  title="Move Down"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  type="button"
                                  disabled={Boolean(regeneratingKey)}
                                  onClick={() => handleRegenerate('question', sec.sectionId, q.questionId)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#084A86] border border-sky-200 text-[11px] font-bold cursor-pointer"
                                  title="Regenerate this question with Gemini AI"
                                >
                                  {isQRegen ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Sparkles className="w-3 h-3" />
                                  )}
                                  Regen
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteQuestion(sIdx, qIdx)}
                                  className="p-1 rounded hover:bg-rose-50 text-rose-600 cursor-pointer"
                                  title="Delete question"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <textarea
                              rows={2}
                              value={q.prompt}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateSections((secs) =>
                                  secs.map((s, si) =>
                                    si === sIdx
                                      ? {
                                          ...s,
                                          questions: s.questions.map((item, qi) =>
                                            qi === qIdx ? { ...item, prompt: val } : item
                                          )
                                        }
                                      : s
                                  )
                                );
                              }}
                              dir={paper.language === 'Urdu' ? 'rtl' : 'ltr'}
                              className="w-full rounded-xl border border-zinc-300 bg-white p-2.5 text-xs font-medium text-zinc-950 focus:outline-none focus:border-[#084A86]"
                            />

                            {/* MCQ Options + Answer Key Correct Option Selector */}
                            {q.questionType === 'MCQ' && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {(q.options || []).map((opt, oIdx) => {
                                  const isCorrect = (ans.correctOption || 'A') === opt.label;
                                  return (
                                    <div
                                      key={opt.label}
                                      className={`flex items-center gap-2 p-1.5 rounded-xl border ${
                                        isCorrect
                                          ? 'border-emerald-400 bg-emerald-50/50'
                                          : 'border-zinc-200 bg-white'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateAnswerField(q.questionId, 'correctOption', opt.label)
                                        }
                                        title="Click to mark as Correct Answer for Answer Key"
                                        className={`w-6 h-6 rounded-full text-[11px] font-bold shrink-0 cursor-pointer ${
                                          isCorrect
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                      <input
                                        type="text"
                                        value={opt.text}
                                        dir={paper.language === 'Urdu' ? 'rtl' : 'ltr'}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          updateSections((secs) =>
                                            secs.map((s, si) =>
                                              si === sIdx
                                                ? {
                                                    ...s,
                                                    questions: s.questions.map((item, qi) =>
                                                      qi === qIdx
                                                        ? {
                                                            ...item,
                                                            options: item.options.map((oo, oi) =>
                                                              oi === oIdx ? { ...oo, text: val } : oo
                                                            )
                                                          }
                                                        : item
                                                    )
                                                  }
                                                : s
                                            )
                                          );
                                        }}
                                        className="w-full text-xs text-zinc-900 bg-transparent focus:outline-none"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Answer Key Quick Note for Non-MCQ */}
                            {q.questionType !== 'MCQ' && (
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                                <span className="text-[10px] font-bold uppercase text-emerald-700 shrink-0">
                                  Key Answer:
                                </span>
                                <input
                                  type="text"
                                  value={ans.answerText || ''}
                                  onChange={(e) =>
                                    updateAnswerField(q.questionId, 'answerText', e.target.value)
                                  }
                                  placeholder="Suggested answer / rubric note (saved only in separate Answer Key)..."
                                  className="w-full h-7 rounded-lg border border-zinc-200 bg-white px-2.5 text-[11px] text-zinc-700"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleAddQuestion(sIdx)}
                        className="w-full h-8 rounded-xl border-dashed text-xs font-bold text-[#084A86] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Question to {sec.title}
                      </Button>
                    </div>
                  </div>
                );
              })}

              <Button
                type="button"
                variant="outline"
                onClick={handleAddSection}
                className="w-full h-10 rounded-2xl border-dashed text-xs font-bold text-zinc-700 cursor-pointer"
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add New Paper Section
              </Button>
            </div>
          )}

          {/* RIGHT: Live A4 Student Examination Paper Preview (Strictly Answer-Free) */}
          {(viewTab === 'preview' || viewTab === 'split') && (
            <div className={viewTab === 'split' ? 'xl:col-span-5' : 'max-w-4xl mx-auto w-full'}>
              <div
                dir={paper.language === 'Urdu' ? 'rtl' : 'ltr'}
                className="bg-white border-2 border-zinc-300 rounded-xl shadow-lg p-6 sm:p-8 space-y-5 sticky top-4 max-h-[85vh] overflow-y-auto"
              >
                {/* Live Preview Institution Header */}
                <div className="border-2 border-[#084A86] rounded-xl p-3.5 flex items-center gap-3">
                  <img
                    src={institution?.schoolLogo || '/pak-royal-college-logo.png'}
                    alt="Institution Logo"
                    className="w-14 h-14 object-contain shrink-0"
                  />
                  <div className="flex-1 text-center">
                    <div className="text-sm sm:text-base font-black uppercase text-zinc-950 tracking-tight">
                      {institution?.schoolName || 'Pak Royal College Sharaqpur'}
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      {institution?.address || 'Official Examination Assessment'}
                    </div>
                    <div className="text-xs font-bold text-[#084A86] mt-0.5 uppercase">
                      {paper.examType || 'Examination'}{' '}
                      {paper.academicSession ? `(${paper.academicSession})` : ''}
                    </div>
                    <div className="text-xs font-bold text-zinc-900">{paper.paperTitle}</div>
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-zinc-50 border border-zinc-200 rounded-lg p-3 text-[11px]">
                  <div>
                    <strong>Class:</strong> {paper.className}
                    {paper.section ? ` (${paper.section})` : ''}
                  </div>
                  <div>
                    <strong>Subject:</strong> {paper.subject}
                  </div>
                  <div>
                    <strong>Date:</strong>{' '}
                    {paper.examDate || new Date().toLocaleDateString('en-GB')}
                  </div>
                  <div>
                    <strong>Session:</strong> {paper.academicSession || 'Current'}
                  </div>
                  <div>
                    <strong>Duration:</strong> {paper.duration}
                  </div>
                  <div>
                    <strong>Total Marks:</strong>{' '}
                    <span className="font-black text-[#084A86]">{liveTotalMarks}</span>
                  </div>
                </div>

                {/* Student Name & Roll Field */}
                <div className="border border-zinc-300 rounded-lg px-3 py-2 flex flex-wrap justify-between gap-2 text-[11px] font-bold text-zinc-800">
                  <span>Student Name: _________________________</span>
                  <span>Roll No: _________________</span>
                </div>

                {/* Sections & Questions Preview */}
                <div className="space-y-5">
                  {(paper.sections || []).map((sec) => (
                    <div key={sec.sectionId} className="space-y-2.5">
                      <div className="bg-zinc-100 border border-zinc-300 rounded-md px-3 py-1.5 flex items-center justify-between text-xs font-bold text-zinc-950">
                        <span>{sec.title}</span>
                        <span className="text-[#084A86]">[{sec.totalSectionMarks} Marks]</span>
                      </div>
                      {sec.instruction && (
                        <div className="text-[11px] italic text-zinc-600">
                          Note: {sec.instruction}
                        </div>
                      )}

                      <div className="space-y-3">
                        {(sec.questions || []).map((q) => (
                          <div key={q.questionId} className="text-xs text-zinc-900 space-y-1.5">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <strong>Q{q.questionNumber}.</strong> {q.prompt}
                              </div>
                              <span className="font-bold text-zinc-600 shrink-0">({q.marks})</span>
                            </div>

                            {q.questionType === 'MCQ' && Array.isArray(q.options) && (
                              <div className="grid grid-cols-2 gap-1.5 pl-4 text-[11px] text-zinc-800">
                                {q.options.map((opt) => (
                                  <div key={opt.label}>
                                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-zinc-500 text-[10px] font-bold mr-1">
                                      {opt.label}
                                    </span>
                                    {opt.text}
                                  </div>
                                ))}
                              </div>
                            )}

                            {q.questionType === 'TRUE_FALSE' && (
                              <div className="pl-4 text-[11px] text-zinc-600">
                                [ &nbsp; ] True &nbsp;&nbsp;&nbsp;&nbsp; [ &nbsp; ] False
                              </div>
                            )}

                            {showAnswerLines &&
                              q.questionType !== 'MCQ' &&
                              q.questionType !== 'TRUE_FALSE' &&
                              Number(q.answerLines) > 0 && (
                                <div className="pl-4 space-y-2 pt-1">
                                  {Array.from({
                                    length: Math.min(4, Number(q.answerLines))
                                  }).map((_, idx) => (
                                    <div
                                      key={idx}
                                      className="border-b border-dotted border-zinc-300 h-3"
                                    />
                                  ))}
                                </div>
                              )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
