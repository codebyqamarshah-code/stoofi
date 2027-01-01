'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Sparkles,
  BookOpen,
  CheckSquare,
  SlidersHorizontal,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  UploadCloud,
  Layers
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const SUPPORTED_QUESTION_TYPES = [
  { value: 'MCQ', label: 'MCQs', defaultMarks: 1 },
  { value: 'SHORT', label: 'Short Questions', defaultMarks: 2 },
  { value: 'LONG', label: 'Long Questions', defaultMarks: 5 },
  { value: 'VERY_SHORT', label: 'Very Short Questions', defaultMarks: 1 },
  { value: 'TRUE_FALSE', label: 'True / False', defaultMarks: 1 },
  { value: 'FILL_BLANKS', label: 'Fill in the Blanks', defaultMarks: 1 },
  { value: 'DEFINITIONS', label: 'Definitions', defaultMarks: 2 },
  { value: 'NUMERICAL', label: 'Numerical Questions', defaultMarks: 4 },
  { value: 'CUSTOM', label: 'Custom Question Type', defaultMarks: 3 }
];

const PAPER_PATTERNS = [
  {
    id: 'std-30',
    name: '30 Marks Standard Test (10 MCQ×1, 5 Short×2, 2 Long×5)',
    totalMarks: 30,
    duration: '60 Minutes',
    rows: [
      { questionType: 'MCQ', label: 'Multiple Choice Questions (MCQs)', count: 10, marksPerQuestion: 1, sectionTitle: 'Section A — Multiple Choice Questions' },
      { questionType: 'SHORT', label: 'Short Questions', count: 5, marksPerQuestion: 2, sectionTitle: 'Section B — Short Answer Questions' },
      { questionType: 'LONG', label: 'Long Questions', count: 2, marksPerQuestion: 5, sectionTitle: 'Section C — Long / Essay Questions' }
    ]
  },
  {
    id: 'mid-50',
    name: '50 Marks Mid-Term Exam (12 MCQ×1, 9 Short×2, 4 Long×5)',
    totalMarks: 50,
    duration: '90 Minutes',
    rows: [
      { questionType: 'MCQ', label: 'Multiple Choice Questions (MCQs)', count: 12, marksPerQuestion: 1, sectionTitle: 'Section A — Objective MCQs' },
      { questionType: 'SHORT', label: 'Short Questions', count: 9, marksPerQuestion: 2, sectionTitle: 'Section B — Short Answer Questions' },
      { questionType: 'LONG', label: 'Long Questions', count: 4, marksPerQuestion: 5, sectionTitle: 'Section C — Detailed Questions' }
    ]
  },
  {
    id: 'board-75',
    name: '75 Marks Final Board Pattern (15 MCQ×1, 18 Short×2, 3 Long×8)',
    totalMarks: 75,
    duration: '2 Hours 30 Minutes',
    rows: [
      { questionType: 'MCQ', label: 'Multiple Choice Questions (MCQs)', count: 15, marksPerQuestion: 1, sectionTitle: 'Part I — Objective (MCQs)' },
      { questionType: 'SHORT', label: 'Short Questions', count: 18, marksPerQuestion: 2, sectionTitle: 'Part II — Short Answer Questions' },
      { questionType: 'LONG', label: 'Long Questions', count: 3, marksPerQuestion: 8, sectionTitle: 'Part III — Descriptive Questions' }
    ]
  }
];

export default function GeneratePaperWizard({
  academicContext,
  preselectedTextbook = null,
  initialConfig = null,
  onGeneratedPaper,
  onNavigateToBooks
}) {
  const sessions = useMemo(() => academicContext?.sessions || [], [academicContext?.sessions]);
  const classes = useMemo(() => academicContext?.classes || [], [academicContext?.classes]);
  const sections = useMemo(() => academicContext?.sections || [], [academicContext?.sections]);
  const subjects = useMemo(() => academicContext?.subjects || [], [academicContext?.subjects]);
  const examTypes = useMemo(() => academicContext?.examTypes || [], [academicContext?.examTypes]);
  const settings = academicContext?.moduleSettings || {};
  const aiStatus = academicContext?.aiStatus || {};

  // Step 1 — Academic Information
  const [academicSession, setAcademicSession] = useState(
    initialConfig?.academicSession || sessions[0] || ''
  );
  const [className, setClassName] = useState(
    initialConfig?.className || preselectedTextbook?.className || classes[0]?.name || ''
  );
  const [section, setSection] = useState(initialConfig?.section || '');
  const [subject, setSubject] = useState(
    initialConfig?.subject || preselectedTextbook?.subject || subjects[0]?.name || ''
  );
  const [examType, setExamType] = useState(
    initialConfig?.examType || examTypes[0] || 'Mid-Term Examination'
  );
  const [examDate, setExamDate] = useState(new Date().toISOString().split('T')[0]);
  const [paperTitle, setPaperTitle] = useState(
    initialConfig?.paperTitle || (subject && examType ? `${subject} — ${examType}` : '')
  );

  // Step 2 & 3 — Textbooks & Chapters
  const [textbooks, setTextbooks] = useState([]);
  const [textbooksLoading, setTextbooksLoading] = useState(true);
  const [showAllTextbooks, setShowAllTextbooks] = useState(false);
  const [selectedTextbookId, setSelectedTextbookId] = useState(
    initialConfig?.textbookId || preselectedTextbook?._id || ''
  );
  const [chapters, setChapters] = useState([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [selectedChapterIds, setSelectedChapterIds] = useState(
    initialConfig?.selectedChapterIds || []
  );

  // Step 4 — Paper Configuration
  const [totalMarks, setTotalMarks] = useState(initialConfig?.totalMarks || 30);
  const [duration, setDuration] = useState(
    initialConfig?.duration || settings.defaultDuration || '90 Minutes'
  );
  const [difficulty, setDifficulty] = useState(
    initialConfig?.difficulty || settings.defaultDifficulty || 'Medium'
  );
  const [language, setLanguage] = useState(
    initialConfig?.language || settings.defaultLanguage || 'English'
  );
  const [customInstructions, setCustomInstructions] = useState(
    initialConfig?.customInstructions || ''
  );

  // Step 5 — Question Distribution
  const [distribution, setDistribution] = useState(
    initialConfig?.distribution && initialConfig.distribution.length > 0
      ? initialConfig.distribution
      : PAPER_PATTERNS[0].rows
  );

  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  const initialTextbookIdRef = useRef(selectedTextbookId);
  const initialSubjectRef = useRef(subject);
  const initialChapterIdsRef = useRef(initialConfig?.selectedChapterIds || []);

  // Fetch Ready Digital Textbooks
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setTextbooksLoading(true);
        const res = await api.get('/ai-paper-generator/textbooks?status=Completed');
        if (active && res?.success && Array.isArray(res.data)) {
          setTextbooks(res.data);
          if (!initialTextbookIdRef.current && res.data.length > 0) {
            const subj = initialSubjectRef.current;
            const matching = res.data.find(
              (t) =>
                subj &&
                t.subject?.toLowerCase() === subj.toLowerCase()
            );
            if (matching) setSelectedTextbookId(matching._id);
          }
        }
      } catch {
        // Handled via empty state
      } finally {
        if (active) setTextbooksLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Load chapters whenever selectedTextbookId changes
  useEffect(() => {
    if (!selectedTextbookId) {
      setChapters([]);
      return;
    }
    let active = true;
    (async () => {
      try {
        setChaptersLoading(true);
        const res = await api.get(`/ai-paper-generator/textbooks/${selectedTextbookId}/chapters`);
        if (active && res?.success && Array.isArray(res.data)) {
          setChapters(res.data);
          const presetChapters = initialChapterIdsRef.current;
          if (presetChapters.length > 0) {
            const validIds = new Set(res.data.map((c) => String(c._id)));
            setSelectedChapterIds(
              presetChapters.filter((id) => validIds.has(String(id)))
            );
            initialChapterIdsRef.current = [];
          } else {
            // Select first chapter by default for smooth UX
            setSelectedChapterIds(res.data[0] ? [String(res.data[0]._id)] : []);
          }
        }
      } catch (err) {
        toast.error(err.message || 'Failed to load textbook chapters.');
      } finally {
        if (active) setChaptersLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedTextbookId]);

  const displayedTextbooks = useMemo(() => {
    if (showAllTextbooks || !subject) return textbooks;
    const matched = textbooks.filter(
      (tb) =>
        tb.subject?.toLowerCase().includes(subject.toLowerCase()) ||
        subject.toLowerCase().includes(tb.subject?.toLowerCase() || '')
    );
    return matched.length > 0 ? matched : textbooks;
  }, [textbooks, subject, showAllTextbooks]);

  const classSections = useMemo(() => {
    const matchedClass = classes.find((c) => c.name === className);
    if (matchedClass?.sections?.length > 0) return matchedClass.sections;
    return sections;
  }, [classes, className, sections]);

  const calculatedMarks = useMemo(() => {
    const sum = distribution.reduce(
      (acc, row) => acc + (Number(row.count) || 0) * (Number(row.marksPerQuestion) || 0),
      0
    );
    return Math.round(sum * 100) / 100;
  }, [distribution]);

  const totalQuestionsRequested = useMemo(
    () => distribution.reduce((acc, row) => acc + (parseInt(row.count, 10) || 0), 0),
    [distribution]
  );

  const marksMatch = Math.abs(calculatedMarks - Number(totalMarks || 0)) < 0.001;
  const marksDiff = Math.round((calculatedMarks - Number(totalMarks || 0)) * 100) / 100;

  const selectedChaptersWordCount = useMemo(() => {
    const chosen = new Set(selectedChapterIds.map(String));
    return chapters
      .filter((c) => chosen.has(String(c._id)))
      .reduce((s, c) => s + (c.wordCount || 0), 0);
  }, [chapters, selectedChapterIds]);

  const toggleChapter = (id) => {
    const strId = String(id);
    setSelectedChapterIds((prev) =>
      prev.includes(strId) ? prev.filter((x) => x !== strId) : [...prev, strId]
    );
  };

  const applyPatternPreset = (preset) => {
    setTotalMarks(preset.totalMarks);
    setDuration(preset.duration);
    setDistribution(preset.rows.map((r) => ({ ...r })));
  };

  const addDistributionRow = () => {
    const nextLetter = String.fromCharCode(65 + distribution.length);
    setDistribution((prev) => [
      ...prev,
      {
        questionType: 'VERY_SHORT',
        label: 'Very Short Questions',
        count: 5,
        marksPerQuestion: 1,
        sectionTitle: `Section ${nextLetter} — Very Short Questions`,
        customPrompt: ''
      }
    ]);
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    setGenError('');

    if (!className.trim() || !subject.trim()) {
      setGenError('Please select Class / Program and Subject in Step 1.');
      return;
    }
    if (!selectedTextbookId) {
      setGenError('Please select a Digital Textbook in Step 2.');
      return;
    }
    if (selectedChapterIds.length === 0) {
      setGenError('Please select at least one chapter in Step 3.');
      return;
    }
    if (!marksMatch) {
      setGenError(
        `Marks distribution mismatch: configured questions total ${calculatedMarks} marks, which must equal Total Marks (${totalMarks}).`
      );
      return;
    }

    const finalTitle = paperTitle.trim() || `${subject} — ${examType || 'Examination'}`;

    try {
      setGenerating(true);
      const res = await api.post(
        '/ai-paper-generator/papers',
        {
          paperTitle: finalTitle,
          academicSession,
          className,
          section,
          subject,
          examType,
          examDate,
          duration,
          totalMarks: Number(totalMarks),
          difficulty,
          language,
          customInstructions,
          textbookId: selectedTextbookId,
          selectedChapterIds,
          distribution
        },
        { timeout: 90000 }
      );

      if (res?.success && res.data?.paper) {
        toast.success('Draft paper generated! Opening Paper Editor for teacher review...');
        if (onGeneratedPaper) {
          onGeneratedPaper(res.data.paper, res.data.answerKey);
        }
      }
    } catch (err) {
      const msg = err.message || 'AI paper generation failed.';
      setGenError(msg);
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <form onSubmit={handleGenerate} className="space-y-6">
      {!aiStatus.configured && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
          <div>
            <div className="font-bold text-sm">Gemini AI Configuration Missing</div>
            <p className="mt-0.5">
              <code>GEMINI_API_KEY</code> is not configured on the server. Set{' '}
              <code>GEMINI_API_KEY</code> and <code>GEMINI_MODEL</code> in your environment variables to enable AI question generation.
            </p>
          </div>
        </div>
      )}

      {/* STEP 1: Academic Information */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 border-b border-zinc-100 pb-3">
          <span
            className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center"
            style={{ backgroundColor: '#084A86', color: '#ffffff' }}
          >
            1
          </span>
          <div>
            <h3 className="text-sm font-bold text-zinc-950">Select Academic Information</h3>
            <p className="text-xs text-zinc-500">
              Live sessions, classes/programs, sections, subjects, and exam types from Stoofi ERP.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Academic Session</Label>
            <select
              value={academicSession}
              onChange={(e) => setAcademicSession(e.target.value)}
              className="w-full h-9 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900"
            >
              {sessions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">
              Class / Program <span className="text-rose-500">*</span>
            </Label>
            <select
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              required
              className="w-full h-9 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900"
            >
              <option value="">-- Select Class / Program --</option>
              {classes.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} {c.code ? `(${c.code})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Section (Optional)</Label>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="w-full h-9 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900"
            >
              <option value="">All Sections</option>
              {classSections.map((secName) => (
                <option key={secName} value={secName}>
                  Section {secName}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">
              Subject <span className="text-rose-500">*</span>
            </Label>
            <select
              value={subject}
              onChange={(e) => {
                const nextSubj = e.target.value;
                setSubject(nextSubj);
                setPaperTitle(`${nextSubj} — ${examType || 'Examination'}`);
                const matchingTb = textbooks.find(
                  (t) => t.subject?.toLowerCase() === nextSubj.toLowerCase()
                );
                if (matchingTb) setSelectedTextbookId(matchingTb._id);
              }}
              required
              className="w-full h-9 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900"
            >
              <option value="">-- Select Subject --</option>
              {subjects.map((s) => (
                <option key={s._id || s.name} value={s.name}>
                  {s.name} {s.code ? `(${s.code})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Exam Type</Label>
            <input
              list="aipg-examtypes-list"
              value={examType}
              onChange={(e) => {
                setExamType(e.target.value);
                if (subject) setPaperTitle(`${subject} — ${e.target.value}`);
              }}
              placeholder="e.g. Mid-Term Examination"
              className="w-full h-9 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900"
            />
            <datalist id="aipg-examtypes-list">
              {examTypes.map((et) => (
                <option key={et} value={et} />
              ))}
              <option value="Monthly Test" />
              <option value="Mid-Term Examination" />
              <option value="Send-Up Examination" />
              <option value="Final Term Examination" />
            </datalist>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">
              Paper Title <span className="text-rose-500">*</span>
            </Label>
            <Input
              value={paperTitle}
              onChange={(e) => setPaperTitle(e.target.value)}
              placeholder="e.g. Physics Class 11 — Mid-Term Paper"
              required
              className="h-9 text-xs bg-white border-zinc-300 text-zinc-950 rounded-xl"
            />
          </div>
        </div>
      </div>

      {/* STEP 2: Select Digital Textbook */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span
              className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center"
              style={{ backgroundColor: '#084A86', color: '#ffffff' }}
            >
              2
            </span>
            <div>
              <h3 className="text-sm font-bold text-zinc-950">Select Digital Textbook</h3>
              <p className="text-xs text-zinc-500">
                Choose an extracted Library textbook PDF as the verified knowledge source.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {textbooks.length > displayedTextbooks.length && (
              <button
                type="button"
                onClick={() => setShowAllTextbooks(!showAllTextbooks)}
                className="text-xs font-bold text-[#084A86] hover:underline cursor-pointer"
              >
                {showAllTextbooks ? 'Filter by Subject' : `Show All Textbooks (${textbooks.length})`}
              </button>
            )}
            {onNavigateToBooks && (
              <Button
                type="button"
                variant="outline"
                onClick={onNavigateToBooks}
                className="h-8 text-xs font-bold rounded-xl cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5 mr-1" /> Upload New Textbook
              </Button>
            )}
          </div>
        </div>

        {textbooksLoading ? (
          <div className="py-8 text-center text-xs text-zinc-500 font-semibold">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1.5 text-[#084A86]" />
            Loading processed digital textbooks...
          </div>
        ) : textbooks.length === 0 ? (
          <div className="p-8 text-center bg-zinc-50 rounded-xl border border-dashed border-zinc-300 space-y-2">
            <BookOpen className="w-8 h-8 text-zinc-400 mx-auto" />
            <div className="text-xs font-bold text-zinc-800">
              No Processed Digital Textbooks Available Yet
            </div>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Upload a textbook PDF in Digital Book Management first so chapters can be extracted and selected here.
            </p>
            {onNavigateToBooks && (
              <Button
                type="button"
                onClick={onNavigateToBooks}
                style={{ backgroundColor: '#084A86' }}
                className="mt-2 h-8 text-xs font-bold text-white rounded-xl cursor-pointer"
              >
                Open Digital Book Management
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {displayedTextbooks.map((tb) => {
              const isSelected = String(tb._id) === String(selectedTextbookId);
              return (
                <div
                  key={tb._id}
                  onClick={() => setSelectedTextbookId(tb._id)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#084A86] bg-sky-50/60 shadow-xs'
                      : 'border-zinc-200 hover:border-zinc-300 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-zinc-950">{tb.title}</div>
                    {isSelected && <CheckCircle2 className="w-4 h-4 text-[#084A86] shrink-0" />}
                  </div>
                  <div className="text-[11px] font-semibold text-[#009966] mt-1">
                    {tb.subject} {tb.className ? `• ${tb.className}` : ''}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    {tb.chaptersCount || 0} Chapters • {tb.totalPages || 0} Pages
                    {tb.publisher ? ` • ${tb.publisher}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* STEP 3: Select Chapters */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span
              className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center"
              style={{ backgroundColor: '#084A86', color: '#ffffff' }}
            >
              3
            </span>
            <div>
              <h3 className="text-sm font-bold text-zinc-950">
                Select Chapters ({selectedChapterIds.length} Selected)
              </h3>
              <p className="text-xs text-zinc-500">
                Only content from the checked chapters below will be sent to the AI generator (~
                {selectedChaptersWordCount.toLocaleString()} words selected).
              </p>
            </div>
          </div>

          {chapters.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedChapterIds(chapters.map((c) => String(c._id)))}
                className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-xs font-bold text-zinc-800 cursor-pointer"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setSelectedChapterIds([])}
                className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-xs font-bold text-zinc-600 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {!selectedTextbookId ? (
          <div className="py-6 text-center text-xs text-zinc-500">
            Select a digital textbook in Step 2 to view its extracted chapters.
          </div>
        ) : chaptersLoading ? (
          <div className="py-6 text-center text-xs text-zinc-500">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-[#084A86]" />
            Loading chapters...
          </div>
        ) : chapters.length === 0 ? (
          <div className="py-6 text-center text-xs text-rose-600 font-semibold">
            This textbook has 0 extracted chapters. Open Digital Book Management to reprocess or edit chapter boundaries.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pr-1">
            {chapters.map((ch) => {
              const checked = selectedChapterIds.includes(String(ch._id));
              return (
                <label
                  key={ch._id}
                  className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                    checked
                      ? 'border-[#009966] bg-emerald-50/50'
                      : 'border-zinc-200 hover:bg-zinc-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleChapter(ch._id)}
                    className="mt-0.5 rounded border-zinc-300 text-[#009966]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-950 truncate">
                        Chapter {ch.chapterNumber}: {ch.title}
                      </span>
                      <span className="text-[10px] font-bold text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded shrink-0">
                        Pp. {ch.startPage}–{ch.endPage}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-0.5 line-clamp-1">
                      {ch.summary || `${ch.wordCount || 0} words`}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* STEP 4: Configure Paper */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 border-b border-zinc-100 pb-3">
          <span
            className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center"
            style={{ backgroundColor: '#084A86', color: '#ffffff' }}
          >
            4
          </span>
          <div>
            <h3 className="text-sm font-bold text-zinc-950">Configure Paper Parameters</h3>
            <p className="text-xs text-zinc-500">
              Set total marks, duration, difficulty level, language, and custom instructions.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">
              Total Marks <span className="text-rose-500">*</span>
            </Label>
            <Input
              type="number"
              min="1"
              max="500"
              step="0.5"
              value={totalMarks}
              onChange={(e) => setTotalMarks(Number(e.target.value) || 0)}
              className="h-9 text-xs font-bold bg-white border-zinc-300 rounded-xl"
              required
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Paper Duration</Label>
            <input
              list="aipg-durations"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full h-9 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900"
            />
            <datalist id="aipg-durations">
              <option value="45 Minutes" />
              <option value="60 Minutes" />
              <option value="90 Minutes" />
              <option value="2 Hours" />
              <option value="2 Hours 30 Minutes" />
              <option value="3 Hours" />
            </datalist>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Difficulty</Label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="w-full h-9 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900"
            >
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
              <option value="Mixed">Mixed (Balanced)</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Paper Language</Label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full h-9 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900"
            >
              <option value="English">English</option>
              <option value="Urdu">Urdu (اردو)</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Exam Date</Label>
            <Input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="h-9 text-xs bg-white border-zinc-300 rounded-xl"
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-bold text-zinc-700 uppercase">
            Custom Teacher Instructions for AI (Optional)
          </Label>
          <textarea
            rows={2}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="e.g. Focus on SI unit conversions, vector resolution, and include conceptual analytical questions..."
            className="w-full rounded-xl border border-zinc-300 bg-white p-2.5 text-xs text-zinc-900 focus:outline-none focus:border-[#084A86]"
          />
        </div>
      </div>

      {/* STEP 5: Question Distribution & Marks Validation */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-zinc-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span
              className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center"
              style={{ backgroundColor: '#084A86', color: '#ffffff' }}
            >
              5
            </span>
            <div>
              <h3 className="text-sm font-bold text-zinc-950">
                Question Distribution &amp; Automatic Marks Validation
              </h3>
              <p className="text-xs text-zinc-500">
                Configure sections, question types, quantities, and marks. Section subtotals must match Total Marks ({totalMarks}).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {PAPER_PATTERNS.map((pat) => (
              <button
                key={pat.id}
                type="button"
                onClick={() => applyPatternPreset(pat)}
                className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-sky-50 hover:text-[#084A86] border border-zinc-200 text-[11px] font-bold text-zinc-700 cursor-pointer"
              >
                {pat.totalMarks}M Preset
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          {distribution.map((row, idx) => {
            const rowSubtotal =
              Math.round((Number(row.count) || 0) * (Number(row.marksPerQuestion) || 0) * 100) /
              100;

            return (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2.5 items-end bg-zinc-50/80 border border-zinc-200 rounded-xl p-3"
              >
                <div className="col-span-12 sm:col-span-3">
                  <label className="text-[10px] font-bold uppercase text-zinc-500">
                    Question Type
                  </label>
                  <select
                    value={row.questionType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      const found = SUPPORTED_QUESTION_TYPES.find((t) => t.value === nextType);
                      const letter = String.fromCharCode(65 + idx);
                      setDistribution((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? {
                                ...r,
                                questionType: nextType,
                                label: found?.label || 'Custom Questions',
                                marksPerQuestion: found?.defaultMarks || r.marksPerQuestion,
                                sectionTitle: `Section ${letter} — ${found?.label || 'Custom Questions'}`
                              }
                            : r
                        )
                      );
                    }}
                    className="mt-1 w-full h-8 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-900"
                  >
                    {SUPPORTED_QUESTION_TYPES.map((qt) => (
                      <option key={qt.value} value={qt.value}>
                        {qt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-12 sm:col-span-4">
                  <label className="text-[10px] font-bold uppercase text-zinc-500">
                    Section Heading / Custom Label
                  </label>
                  <Input
                    value={row.sectionTitle}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDistribution((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, sectionTitle: val, label: val } : r))
                      );
                    }}
                    className="mt-1 h-8 text-xs bg-white"
                  />
                </div>

                <div className="col-span-4 sm:col-span-2">
                  <label className="text-[10px] font-bold uppercase text-zinc-500">Quantity</label>
                  <Input
                    type="number"
                    min="1"
                    max="100"
                    value={row.count}
                    onChange={(e) => {
                      const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                      setDistribution((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, count: val } : r))
                      );
                    }}
                    className="mt-1 h-8 text-xs font-bold bg-white"
                  />
                </div>

                <div className="col-span-4 sm:col-span-1">
                  <label className="text-[10px] font-bold uppercase text-zinc-500">Marks/Q</label>
                  <Input
                    type="number"
                    min="0.5"
                    max="50"
                    step="0.5"
                    value={row.marksPerQuestion}
                    onChange={(e) => {
                      const val = Math.max(0.5, Number(e.target.value) || 0.5);
                      setDistribution((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, marksPerQuestion: val } : r))
                      );
                    }}
                    className="mt-1 h-8 text-xs font-bold bg-white"
                  />
                </div>

                <div className="col-span-4 sm:col-span-2 flex items-center justify-between gap-2 pb-1">
                  <span className="text-xs font-black text-[#084A86]">= {rowSubtotal}M</span>
                  {distribution.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setDistribution((p) => p.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove Section"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={addDistributionRow}
            className="h-9 px-3.5 rounded-xl text-xs font-bold cursor-pointer self-start"
          >
            <Plus className="w-3.5 h-3.5 mr-1" /> Add Question Section
          </Button>

          <div
            className={`px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              marksMatch
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {marksMatch ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Exact Marks Match: {totalQuestionsRequested} Questions = {calculatedMarks} /{' '}
                  {totalMarks} Marks
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  Marks Mismatch: Questions sum to {calculatedMarks}M vs Target {totalMarks}M (
                  {marksDiff > 0 ? `+${marksDiff}M over` : `${marksDiff}M short`})
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {genError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{genError}</span>
        </div>
      )}

      {/* Submit Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-zinc-200 rounded-2xl p-4 shadow-xs">
        <div className="text-xs text-zinc-600">
          AI Engine: <strong className="text-zinc-900">{aiStatus.model || 'gemini-3.5-flash-lite'}</strong> • Generated papers open in the{' '}
          <strong>Paper Editor</strong> as a Draft for teacher verification before PDF download.
        </div>

        <Button
          type="submit"
          disabled={generating || !marksMatch || selectedChapterIds.length === 0}
          style={{ backgroundColor: '#084A86' }}
          className="h-10 px-6 rounded-xl text-xs font-bold text-white shadow-sm cursor-pointer disabled:opacity-50"
        >
          {generating ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Analyzing Chapters &amp; Generating Paper...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 mr-2" />
              Generate Examination Paper Draft
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
