import crypto from 'crypto';

export const QUESTION_TYPES_META = {
  MCQ: {
    label: 'Multiple Choice Questions (MCQs)',
    defaultSectionTitle: 'Section A — Multiple Choice Questions (MCQs)',
    defaultInstruction: 'Choose the single best option (A, B, C, or D) for each question.',
    defaultAnswerLines: 0
  },
  VERY_SHORT: {
    label: 'Very Short Questions',
    defaultSectionTitle: 'Very Short Answer Questions',
    defaultInstruction: 'Answer each question in one or two concise sentences.',
    defaultAnswerLines: 2
  },
  SHORT: {
    label: 'Short Questions',
    defaultSectionTitle: 'Section B — Short Answer Questions',
    defaultInstruction: 'Write clear and concise answers to the following short questions.',
    defaultAnswerLines: 4
  },
  LONG: {
    label: 'Long Questions',
    defaultSectionTitle: 'Section C — Detailed / Long Answer Questions',
    defaultInstruction: 'Give comprehensive, well-structured answers with examples or diagrams where relevant.',
    defaultAnswerLines: 10
  },
  TRUE_FALSE: {
    label: 'True / False',
    defaultSectionTitle: 'True / False Statements',
    defaultInstruction: 'State whether each of the following statements is True or False.',
    defaultAnswerLines: 1
  },
  FILL_BLANKS: {
    label: 'Fill in the Blanks',
    defaultSectionTitle: 'Fill in the Blanks',
    defaultInstruction: 'Complete each sentence with the accurate term from the syllabus.',
    defaultAnswerLines: 1
  },
  DEFINITIONS: {
    label: 'Definitions',
    defaultSectionTitle: 'Key Definitions & Terminology',
    defaultInstruction: 'Define each of the following terms accurately.',
    defaultAnswerLines: 3
  },
  NUMERICAL: {
    label: 'Numerical Questions',
    defaultSectionTitle: 'Numerical & Problem-Solving Questions',
    defaultInstruction: 'Show complete formulas, substitutions, calculations, and proper SI units.',
    defaultAnswerLines: 7
  },
  CUSTOM: {
    label: 'Custom Question Type',
    defaultSectionTitle: 'Special Assessment Section',
    defaultInstruction: 'Attempt the following questions carefully.',
    defaultAnswerLines: 5
  }
};

export class AiConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AiConfigurationError';
    this.isConfigError = true;
    this.statusCode = 503;
  }
}

export function getGeminiConfig(fallbackModel = 'gemini-3.5-flash-lite') {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const model = String(process.env.GEMINI_MODEL || fallbackModel || 'gemini-3.5-flash-lite').trim();
  return {
    configured: Boolean(apiKey),
    apiKey,
    model
  };
}

/**
 * Validates that the question distribution is non-empty and sums strictly to totalMarks.
 */
export function validateMarksDistribution(distribution = [], totalMarks = 0) {
  const parsedTotal = Number(totalMarks);
  if (!Number.isFinite(parsedTotal) || parsedTotal <= 0 || parsedTotal > 500) {
    return {
      valid: false,
      error: 'Total Marks must be a positive number between 1 and 500.',
      normalized: [],
      calculatedTotal: 0
    };
  }

  if (!Array.isArray(distribution) || distribution.length === 0) {
    return {
      valid: false,
      error: 'At least one question type with quantity and marks is required.',
      normalized: [],
      calculatedTotal: 0
    };
  }

  const normalized = [];
  let sumMarks = 0;
  let totalQuestions = 0;

  for (let i = 0; i < distribution.length; i++) {
    const raw = distribution[i] || {};
    const qType = String(raw.questionType || 'SHORT').trim().toUpperCase();
    const count = parseInt(raw.count, 10);
    const marksPerQ = Number(raw.marksPerQuestion);

    if (!Number.isInteger(count) || count <= 0) {
      continue;
    }
    if (!Number.isFinite(marksPerQ) || marksPerQ < 0.5 || marksPerQ > 100) {
      return {
        valid: false,
        error: `Marks per question for "${raw.label || qType}" must be between 0.5 and 100.`,
        normalized: [],
        calculatedTotal: 0
      };
    }

    const meta = QUESTION_TYPES_META[qType] || QUESTION_TYPES_META.CUSTOM;
    const label = String(raw.label || meta.label).trim();
    const sectionTitle =
      String(raw.sectionTitle || '').trim() ||
      `Section ${String.fromCharCode(65 + normalized.length)} — ${label}`;

    sumMarks += count * marksPerQ;
    totalQuestions += count;

    normalized.push({
      questionType: QUESTION_TYPES_META[qType] ? qType : 'CUSTOM',
      label,
      count,
      marksPerQuestion: marksPerQ,
      sectionTitle,
      customPrompt: String(raw.customPrompt || '').trim()
    });
  }

  if (normalized.length === 0) {
    return {
      valid: false,
      error: 'Please set a positive question count for at least one question type.',
      normalized: [],
      calculatedTotal: 0
    };
  }

  if (totalQuestions > 120) {
    return {
      valid: false,
      error: `Total requested questions (${totalQuestions}) exceeds the 120-question single-paper safety limit.`,
      normalized: [],
      calculatedTotal: sumMarks
    };
  }

  const roundedSum = Math.round(sumMarks * 100) / 100;
  const roundedTotal = Math.round(parsedTotal * 100) / 100;

  if (Math.abs(roundedSum - roundedTotal) > 0.001) {
    return {
      valid: false,
      error: `Marks distribution mismatch: selected questions total ${roundedSum} marks, but Total Marks is set to ${roundedTotal}. Adjust quantities or marks so they match exactly.`,
      normalized,
      calculatedTotal: roundedSum
    };
  }

  return {
    valid: true,
    error: null,
    normalized,
    calculatedTotal: roundedSum,
    totalQuestions
  };
}

/**
 * Prepares grounded chapter context from ONLY the selected chapters, respecting token/character limits
 * and tracking real page numbers present in the context so hallucinated page citations can be stripped.
 */
export function buildSelectedChaptersContext(chapters = [], maxTotalChars = 48000) {
  if (!Array.isArray(chapters) || chapters.length === 0) {
    return { contextText: '', totalChars: 0, totalWords: 0, validPagesByChapter: new Map(), chapterMap: new Map() };
  }

  const perChapterBudget = Math.max(3000, Math.floor(maxTotalChars / chapters.length));
  const validPagesByChapter = new Map();
  const chapterMap = new Map();
  const blocks = [];
  let totalChars = 0;
  let totalWords = 0;

  for (const ch of chapters) {
    const chNum = Number(ch.chapterNumber) || 1;
    chapterMap.set(chNum, {
      chapterId: ch._id,
      chapterNumber: chNum,
      title: ch.title,
      startPage: Number(ch.startPage) || 1,
      endPage: Number(ch.endPage) || Number(ch.startPage) || 1
    });

    const pagesSet = new Set();
    let rawText = '';

    if (Array.isArray(ch.chunks) && ch.chunks.length > 0) {
      // Sample evenly across all chunks of the chapter if chapter exceeds perChapterBudget
      const totalChunkChars = ch.chunks.reduce((s, c) => s + (c.text?.length || 0), 0);
      if (totalChunkChars <= perChapterBudget) {
        rawText = ch.chunks.map((c) => c.text).join('\n\n');
      } else {
        const selectedChunks = [];
        let acc = 0;
        const step = Math.max(1, Math.floor(ch.chunks.length / Math.max(2, Math.floor(perChapterBudget / 3000))));
        for (let idx = 0; idx < ch.chunks.length && acc < perChapterBudget; idx += step) {
          const slice = ch.chunks[idx].text.slice(0, perChapterBudget - acc);
          selectedChunks.push(slice);
          acc += slice.length;
        }
        rawText = selectedChunks.join('\n\n');
      }
    } else {
      rawText = String(ch.fullText || '').slice(0, perChapterBudget);
    }

    const pageMatches = rawText.matchAll(/\[Page\s+(\d+)/gi);
    for (const m of pageMatches) {
      const pNum = parseInt(m[1], 10);
      if (pNum >= (ch.startPage || 1) && pNum <= (ch.endPage || 9999)) {
        pagesSet.add(pNum);
      }
    }
    validPagesByChapter.set(chNum, pagesSet);

    const trimmed = rawText.trim();
    totalChars += trimmed.length;
    totalWords += trimmed ? trimmed.split(/\s+/).length : 0;

    blocks.push(
      `=== CHAPTER ${chNum}: ${ch.title} (Valid Page Range: ${ch.startPage} to ${ch.endPage}) ===\n${trimmed}`
    );
  }

  return {
    contextText: blocks.join('\n\n'),
    totalChars,
    totalWords,
    validPagesByChapter,
    chapterMap
  };
}

function parseJsonResponse(rawText = '') {
  const cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const candidates = [cleaned];
  const startIdx = cleaned.indexOf('{');
  const endIdx = cleaned.lastIndexOf('}');
  if (startIdx !== -1 && endIdx > startIdx) {
    candidates.push(cleaned.slice(startIdx, endIdx + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      const noTrailingCommas = candidate.replace(/,\s*([}\]])/g, '$1');
      try {
        return JSON.parse(noTrailingCommas);
      } catch {
        // Try next candidate
      }
    }
  }

  throw new Error('AI returned malformed JSON output. Please retry generation.');
}

export const SUPPORTED_FAST_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest'
];

const DEFAULT_GEMINI_TIMEOUT_MS = 45000;

function resolveTimeoutMs(explicitTimeoutMs) {
  const raw =
    explicitTimeoutMs !== undefined
      ? Number(explicitTimeoutMs)
      : Number(process.env.GEMINI_REQUEST_TIMEOUT_MS || DEFAULT_GEMINI_TIMEOUT_MS);
  if (!Number.isFinite(raw) || raw < 10) return DEFAULT_GEMINI_TIMEOUT_MS;
  return Math.min(raw, 120000);
}

function sanitizeErrorText(text, apiKey) {
  let cleaned = String(text || '');
  if (apiKey) {
    cleaned = cleaned.split(apiKey).join('[REDACTED]');
  }
  return cleaned;
}

export async function callGeminiJson({
  systemInstruction,
  userPrompt,
  modelOverride,
  timeoutMs
}) {
  const cfg = getGeminiConfig(modelOverride);
  if (!cfg.configured) {
    throw new AiConfigurationError(
      'Gemini AI API key is missing. Please configure GEMINI_API_KEY (and optional GEMINI_MODEL) in server environment variables.'
    );
  }

  const candidateModels = Array.from(
    new Set([cfg.model, ...SUPPORTED_FAST_FALLBACK_MODELS].filter(Boolean))
  );
  const requestTimeoutMs = resolveTimeoutMs(timeoutMs);

  const requestBody = JSON.stringify({
    systemInstruction: {
      parts: [{ text: systemInstruction }]
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: userPrompt }]
      }
    ],
    generationConfig: {
      temperature: 0.35,
      responseMimeType: 'application/json'
    }
  });

  let lastErrMessage = '';
  let lastErrStatus = 502;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const activeModel = candidateModels[mIdx];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel)}:generateContent`;
    const maxAttemptsForModel = mIdx === 0 ? 2 : 1;

    for (let attempt = 1; attempt <= maxAttemptsForModel; attempt++) {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), requestTimeoutMs);

      let response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cfg.apiKey
          },
          body: requestBody,
          signal: controller.signal
        });
      } catch (fetchErr) {
        clearTimeout(timeoutHandle);
        if (fetchErr?.name === 'AbortError' || controller.signal.aborted) {
          lastErrStatus = 504;
          lastErrMessage = `Gemini AI request timed out after ${Math.round((requestTimeoutMs / 1000) * 10) / 10}s on ${activeModel}.`;
          if (attempt < maxAttemptsForModel) {
            continue;
          }
          break; // Try next fast Flash-Lite model
        }
        lastErrStatus = 503;
        lastErrMessage = `Gemini AI network error on ${activeModel}: ${sanitizeErrorText(fetchErr?.message || 'Connection failed', cfg.apiKey)}`;
        if (attempt < maxAttemptsForModel) {
          await new Promise((r) => setTimeout(r, 600 * attempt));
          continue;
        }
        break;
      } finally {
        clearTimeout(timeoutHandle);
      }

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        let parsedErr = '';
        try {
          parsedErr = JSON.parse(errText)?.error?.message || '';
        } catch {
          parsedErr = errText.slice(0, 200);
        }
        const safeDetail = sanitizeErrorText(parsedErr || response.statusText, cfg.apiKey);

        if (response.status === 401 || response.status === 403) {
          throw new AiConfigurationError(
            `Gemini API authentication failed (${response.status}): ${safeDetail || 'Invalid or unauthorized GEMINI_API_KEY.'}`
          );
        }

        lastErrStatus = response.status;
        if (response.status === 429) {
          lastErrMessage = `Gemini AI rate limit exceeded (429 on ${activeModel}): ${safeDetail || 'Quota temporarily exhausted. Please wait briefly and retry.'}`;
        } else if (response.status === 503) {
          lastErrMessage = `Gemini AI service temporarily unavailable (503 on ${activeModel}): ${safeDetail || 'High demand. Please retry in a few seconds.'}`;
        } else {
          lastErrMessage = `Gemini AI generation error (${response.status} on ${activeModel}): ${safeDetail}`;
        }

        // Retry or fall back to next fast Flash-Lite model on transient 503/502/504/429/404 errors
        const isTransientOrModelUnavailable = [404, 429, 500, 502, 503, 504].includes(response.status);
        if (isTransientOrModelUnavailable) {
          if (attempt < maxAttemptsForModel) {
            const retryAfterHdr = response.headers?.get?.('retry-after');
            const retryAfterMs =
              retryAfterHdr && /^\d+$/.test(retryAfterHdr)
                ? Math.min(Number(retryAfterHdr) * 1000, 2500)
                : (response.status === 429 ? 1500 : 1200) * attempt;
            await new Promise((r) => setTimeout(r, retryAfterMs));
            continue;
          }
          break; // Try next fast Flash-Lite model
        }

        const err = new Error(lastErrMessage);
        err.statusCode = response.status;
        throw err;
      }

      const payload = await response.json();
      const parts = payload?.candidates?.[0]?.content?.parts || [];
      const textContent = parts
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text)
        .join('\n')
        .trim();

      if (!textContent) {
        lastErrStatus = 502;
        lastErrMessage = `Gemini (${activeModel}) returned an empty response.`;
        continue;
      }

      try {
        return {
          parsed: parseJsonResponse(textContent),
          modelUsed: activeModel
        };
      } catch (parseErr) {
        lastErrStatus = 502;
        lastErrMessage = `Gemini (${activeModel}) returned malformed JSON: ${parseErr.message}`;
        if (attempt < maxAttemptsForModel) {
          await new Promise((r) => setTimeout(r, 600 * attempt));
          continue;
        }
        break;
      }
    }
  }

  const finalErr = new Error(
    lastErrMessage ||
      'Gemini AI service is temporarily experiencing high demand. Please retry in a few seconds.'
  );
  finalErr.statusCode = lastErrStatus;
  throw finalErr;
}

function sanitizeCitation(rawChapterNum, rawPageNum, chapterMap, validPagesByChapter) {
  const chNum = parseInt(rawChapterNum, 10);
  if (!chNum || !chapterMap.has(chNum)) {
    // If only 1 chapter was selected, bind to that single selected chapter without fabricating page numbers
    if (chapterMap.size === 1) {
      const onlyCh = Array.from(chapterMap.values())[0];
      const pageCandidate = parseInt(rawPageNum, 10);
      const validSet = validPagesByChapter.get(onlyCh.chapterNumber);
      const verifiedPage =
        pageCandidate &&
        pageCandidate >= onlyCh.startPage &&
        pageCandidate <= onlyCh.endPage &&
        (!validSet || validSet.size === 0 || validSet.has(pageCandidate))
          ? pageCandidate
          : null;
      return {
        sourceChapterNumber: onlyCh.chapterNumber,
        sourceChapterTitle: onlyCh.title,
        sourcePage: verifiedPage
      };
    }
    return {
      sourceChapterNumber: null,
      sourceChapterTitle: '',
      sourcePage: null
    };
  }

  const chInfo = chapterMap.get(chNum);
  const pageCandidate = parseInt(rawPageNum, 10);
  const validSet = validPagesByChapter.get(chNum);
  const verifiedPage =
    pageCandidate &&
    pageCandidate >= chInfo.startPage &&
    pageCandidate <= chInfo.endPage &&
    (!validSet || validSet.size === 0 || validSet.has(pageCandidate))
      ? pageCandidate
      : null;

  return {
    sourceChapterNumber: chInfo.chapterNumber,
    sourceChapterTitle: chInfo.title,
    sourcePage: verifiedPage
  };
}

function normalizeMcqOptions(rawOptions = [], correctOption = 'A') {
  const labels = ['A', 'B', 'C', 'D'];
  const normalized = [];

  for (let i = 0; i < 4; i++) {
    const item = rawOptions[i];
    let text = '';
    if (typeof item === 'string') {
      text = item.replace(/^[A-Da-d][).:\-]\s*/, '').trim();
    } else if (item && typeof item === 'object') {
      text = String(item.text || item.option || item.value || '')
        .replace(/^[A-Da-d][).:\-]\s*/, '')
        .trim();
    }
    normalized.push({
      label: labels[i],
      text: text || `Option ${labels[i]}`
    });
  }

  let cleanCorrect = String(correctOption || 'A').trim().toUpperCase().replace(/[^A-D]/g, '');
  if (!labels.includes(cleanCorrect)) {
    // Try matching by option text if AI returned full answer text as correctOption
    const matchByText = normalized.find(
      (o) => o.text.toLowerCase() === String(correctOption || '').trim().toLowerCase()
    );
    cleanCorrect = matchByText ? matchByText.label : 'A';
  }

  return { options: normalized, correctOption: cleanCorrect };
}

/**
 * Generates a full examination paper + separate answer key strictly grounded in selected textbook chapters.
 */
export async function generateFullExamPaper({
  paperTitle,
  subject,
  className,
  examType,
  totalMarks,
  difficulty = 'Medium',
  language = 'English',
  customInstructions = '',
  distribution = [],
  chapters = [],
  maxChapterChars = 48000,
  modelOverride
}) {
  const distCheck = validateMarksDistribution(distribution, totalMarks);
  if (!distCheck.valid) {
    throw new Error(distCheck.error);
  }

  const {
    contextText,
    totalChars,
    totalWords,
    validPagesByChapter,
    chapterMap
  } = buildSelectedChaptersContext(chapters, maxChapterChars);

  if (totalChars < 120) {
    throw new Error(
      'The selected chapter(s) contain insufficient readable text (< 120 characters). Please preview or edit the chapter text/boundaries before generating a paper.'
    );
  }

  const warnings = [];
  if (totalWords < distCheck.totalQuestions * 25) {
    warnings.push(
      `Selected chapter(s) contain ~${totalWords} words for ${distCheck.totalQuestions} requested questions. Please review questions carefully to verify coverage.`
    );
  }

  const sectionSpecsText = distCheck.normalized
    .map(
      (sec, idx) =>
        `Section ${idx + 1}:
  - sectionIndex: ${idx}
  - sectionTitle: "${sec.sectionTitle}"
  - questionType: "${sec.questionType}" (${sec.label})
  - EXACT count required: ${sec.count} questions
  - marksPerQuestion: ${sec.marksPerQuestion}
  - sectionSubtotal: ${sec.count * sec.marksPerQuestion} marks${sec.customPrompt ? `\n  - specialSectionInstruction: "${sec.customPrompt}"` : ''}`
    )
    .join('\n\n');

  const systemInstruction = `You are an expert academic examination paper setter for "${subject}" (${className}).
STRICT GROUNDING & QUALITY RULES:
1. Generate every single question EXCLUSIVELY from the provided SELECTED TEXTBOOK CHAPTERS below.
2. NEVER invent facts outside the provided textbook text and NEVER fabricate page numbers. Only report a "sourcePage" integer if that exact "[Page N]" tag appears in the textbook excerpt where the concept is discussed; otherwise set "sourcePage": null.
3. Follow the exact section structure, questionType, question count, and marksPerQuestion specified. Do not generate fewer or more questions than requested.
4. Avoid duplicate or overlapping questions across sections.
5. Difficulty level: ${difficulty}.
6. Output Language: ${language === 'Urdu' ? 'Urdu (Nastaliq / standard academic Urdu script)' : 'English (clear academic examination English)'}.
7. For "MCQ" questions, provide EXACTLY 4 plausible options (A, B, C, D) with unambiguously one correct option ("A", "B", "C", or "D"). For non-MCQ questions, set "options": [].
8. Provide accurate answers and concise marking guidance for the separate teacher Answer Key.
9. If the provided textbook content is sparse on a topic, set "contentWarning" with a brief note rather than inventing unsupported facts.`;

  const userPrompt = `EXAMINATION SPECIFICATION:
- Paper Title: ${paperTitle}
- Subject: ${subject}
- Class / Program: ${className}
- Exam Type: ${examType || 'Examination'}
- Total Marks: ${distCheck.calculatedTotal}
- Difficulty: ${difficulty}
- Language: ${language}
${customInstructions ? `- Teacher Custom Instructions: ${customInstructions}` : ''}

REQUIRED SECTIONS & EXACT QUESTION COUNTS:
${sectionSpecsText}

RETURN STRICT JSON MATCHING THIS EXACT SCHEMA:
{
  "contentWarning": "",
  "sections": [
    {
      "sectionIndex": 0,
      "instruction": "Clear student instruction for this section",
      "questions": [
        {
          "prompt": "Question text without leading question number",
          "difficulty": "Easy|Medium|Hard",
          "options": [
            { "label": "A", "text": "..." },
            { "label": "B", "text": "..." },
            { "label": "C", "text": "..." },
            { "label": "D", "text": "..." }
          ],
          "correctOption": "A",
          "answerText": "Model answer / solution",
          "markingGuidance": "Key points required for full marks",
          "sourceChapterNumber": 1,
          "sourcePage": 12
        }
      ]
    }
  ]
}

SELECTED TEXTBOOK CHAPTER CONTENT:
${contextText}`;

  const { parsed, modelUsed } = await callGeminiJson({
    systemInstruction,
    userPrompt,
    modelOverride
  });

  if (parsed?.contentWarning && String(parsed.contentWarning).trim()) {
    warnings.push(String(parsed.contentWarning).trim());
  }

  const aiSections = Array.isArray(parsed?.sections) ? parsed.sections : [];
  const finalSections = [];
  const answerKeyEntries = [];
  let globalQNum = 1;

  for (let sIdx = 0; sIdx < distCheck.normalized.length; sIdx++) {
    const spec = distCheck.normalized[sIdx];
    const meta = QUESTION_TYPES_META[spec.questionType] || QUESTION_TYPES_META.CUSTOM;
    const matchedAiSec =
      aiSections.find((s) => Number(s?.sectionIndex) === sIdx) || aiSections[sIdx] || {};
    let rawQuestions = Array.isArray(matchedAiSec.questions) ? matchedAiSec.questions : [];

    // Top-up call if AI returned fewer questions than requested for this section
    if (rawQuestions.length < spec.count) {
      const missingCount = spec.count - rawQuestions.length;
      const existingPrompts = rawQuestions.map((q) => q.prompt).filter(Boolean);
      const topUp = await generateSectionQuestionsInternal({
        subject,
        className,
        difficulty,
        language,
        spec: { ...spec, count: missingCount },
        contextText,
        avoidPrompts: existingPrompts,
        modelOverride: modelUsed
      });
      rawQuestions = [...rawQuestions, ...topUp];
    }

    if (rawQuestions.length < spec.count) {
      throw new Error(
        `Selected chapter content did not yield enough distinct ${spec.label} (needed ${spec.count}, generated ${rawQuestions.length}). Select additional chapters or reduce the question count.`
      );
    }

    // Trim strictly to requested count so total marks NEVER drift
    const slicedQuestions = rawQuestions.slice(0, spec.count);
    const sectionId = `sec_${sIdx + 1}_${crypto.randomBytes(3).toString('hex')}`;
    const builtQuestions = [];

    for (let qIdx = 0; qIdx < slicedQuestions.length; qIdx++) {
      const rq = slicedQuestions[qIdx] || {};
      const questionId = `q_${globalQNum}_${crypto.randomBytes(3).toString('hex')}`;
      const cleanPrompt = String(rq.prompt || rq.question || '')
        .replace(/^\s*(?:Q\.?\s*\d+|\d+[).:-])\s*/i, '')
        .trim();

      if (!cleanPrompt) {
        throw new Error(`AI generated an empty question prompt in "${spec.sectionTitle}". Please retry.`);
      }

      const citation = sanitizeCitation(
        rq.sourceChapterNumber,
        rq.sourcePage,
        chapterMap,
        validPagesByChapter
      );

      let options = [];
      let correctOption = '';
      if (spec.questionType === 'MCQ') {
        const mcq = normalizeMcqOptions(rq.options, rq.correctOption);
        options = mcq.options;
        correctOption = mcq.correctOption;
      } else if (spec.questionType === 'TRUE_FALSE') {
        const rawAns = String(rq.correctOption || rq.answerText || 'True').trim();
        correctOption = /false|غلط/i.test(rawAns) ? 'False' : 'True';
      }

      builtQuestions.push({
        questionId,
        questionNumber: globalQNum,
        questionType: spec.questionType,
        prompt: cleanPrompt,
        marks: spec.marksPerQuestion,
        difficulty: ['Easy', 'Medium', 'Hard'].includes(rq.difficulty) ? rq.difficulty : difficulty,
        options,
        answerLines: meta.defaultAnswerLines,
        sourceChapterNumber: citation.sourceChapterNumber,
        sourceChapterTitle: citation.sourceChapterTitle,
        sourcePage: citation.sourcePage
      });

      answerKeyEntries.push({
        questionId,
        sectionId,
        sectionTitle: spec.sectionTitle,
        questionNumber: globalQNum,
        questionType: spec.questionType,
        marks: spec.marksPerQuestion,
        correctOption,
        answerText: String(rq.answerText || (correctOption ? `Correct Answer: ${correctOption}` : '')).trim(),
        markingGuidance: String(
          rq.markingGuidance ||
            (spec.questionType === 'MCQ'
              ? `Award ${spec.marksPerQuestion} mark(s) for option ${correctOption}.`
              : `Award full ${spec.marksPerQuestion} mark(s) for complete textbook-accurate response.`)
        ).trim(),
        sourceChapterTitle: citation.sourceChapterTitle,
        sourcePage: citation.sourcePage
      });

      globalQNum++;
    }

    const totalSectionMarks = Math.round(spec.count * spec.marksPerQuestion * 100) / 100;
    finalSections.push({
      sectionId,
      title: spec.sectionTitle,
      instruction: String(matchedAiSec.instruction || meta.defaultInstruction).trim(),
      questionType: spec.questionType,
      marksPerQuestion: spec.marksPerQuestion,
      totalSectionMarks,
      order: sIdx + 1,
      questions: builtQuestions
    });
  }

  // Final arithmetic invariant check: actual questions MUST sum strictly to totalMarks
  const actualMarksSum =
    Math.round(
      finalSections.reduce(
        (acc, sec) => acc + sec.questions.reduce((s, q) => s + Number(q.marks || 0), 0),
        0
      ) * 100
    ) / 100;

  if (Math.abs(actualMarksSum - distCheck.calculatedTotal) > 0.001) {
    throw new Error(
      `Internal marks verification failed: generated questions total ${actualMarksSum} instead of ${distCheck.calculatedTotal}.`
    );
  }

  return {
    sections: finalSections,
    answerKeyEntries,
    normalizedDistribution: distCheck.normalized,
    totalMarks: actualMarksSum,
    questionsCount: answerKeyEntries.length,
    warnings,
    modelUsed
  };
}

async function generateSectionQuestionsInternal({
  subject,
  className,
  difficulty,
  language,
  spec,
  contextText,
  avoidPrompts = [],
  modelOverride
}) {
  const avoidBlock =
    avoidPrompts.length > 0
      ? `\nDO NOT repeat or paraphrase any of these existing questions:\n${avoidPrompts.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n`
      : '';

  const systemInstruction = `You are an academic examination setter for "${subject}" (${className}).
Generate EXACTLY ${spec.count} distinct "${spec.questionType}" (${spec.label}) question(s) worth ${spec.marksPerQuestion} mark(s) each, strictly grounded in the provided textbook chapters.
Language: ${language === 'Urdu' ? 'Urdu script' : 'English'}. Difficulty: ${difficulty}.
Never invent page citations; only cite a page number if "[Page N]" appears in the text.`;

  const userPrompt = `Generate ${spec.count} question(s) for section "${spec.sectionTitle}".${spec.customPrompt ? `\nSpecial instructions: ${spec.customPrompt}` : ''}${avoidBlock}
Return JSON:
{
  "questions": [
    {
      "prompt": "...",
      "difficulty": "${difficulty}",
      "options": ${spec.questionType === 'MCQ' ? '[{"label":"A","text":"..."},{"label":"B","text":"..."},{"label":"C","text":"..."},{"label":"D","text":"..."}]' : '[]'},
      "correctOption": "${spec.questionType === 'MCQ' ? 'A' : ''}",
      "answerText": "...",
      "markingGuidance": "...",
      "sourceChapterNumber": 1,
      "sourcePage": null
    }
  ]
}

TEXTBOOK EXCERPTS:
${contextText}`;

  const { parsed } = await callGeminiJson({ systemInstruction, userPrompt, modelOverride });
  return Array.isArray(parsed?.questions) ? parsed.questions : [];
}

/**
 * Regenerates a single question OR an entire section grounded in selected textbook chapters.
 */
export async function regenerateSectionOrQuestion({
  subject,
  className,
  difficulty = 'Medium',
  language = 'English',
  section,
  targetQuestion = null,
  existingPrompts = [],
  chapters = [],
  customPrompt = '',
  maxChapterChars = 48000,
  modelOverride
}) {
  const {
    contextText,
    totalChars,
    validPagesByChapter,
    chapterMap
  } = buildSelectedChaptersContext(chapters, maxChapterChars);

  if (totalChars < 100) {
    throw new Error('Selected textbook chapters do not have sufficient readable text for regeneration.');
  }

  const qType = targetQuestion ? targetQuestion.questionType : section.questionType;
  const count = targetQuestion ? 1 : (section.questions?.length || 1);
  const marksPerQ = targetQuestion
    ? Number(targetQuestion.marks) || 1
    : Number(section.marksPerQuestion) || 1;
  const meta = QUESTION_TYPES_META[qType] || QUESTION_TYPES_META.CUSTOM;

  const cfg = getGeminiConfig(modelOverride);
  const rawQuestions = await generateSectionQuestionsInternal({
    subject,
    className,
    difficulty,
    language,
    spec: {
      questionType: qType,
      label: meta.label,
      count,
      marksPerQuestion: marksPerQ,
      sectionTitle: section.title,
      customPrompt
    },
    contextText,
    avoidPrompts: existingPrompts,
    modelOverride: cfg.model
  });

  if (rawQuestions.length < count) {
    throw new Error(`Could not regenerate ${count} distinct question(s) from the selected chapters.`);
  }

  const builtQuestions = [];
  const builtAnswers = [];

  for (let i = 0; i < count; i++) {
    const rq = rawQuestions[i] || {};
    const qId =
      targetQuestion && i === 0
        ? targetQuestion.questionId
        : `q_regen_${Date.now()}_${i}_${crypto.randomBytes(2).toString('hex')}`;
    const qNum =
      targetQuestion && i === 0
        ? targetQuestion.questionNumber
        : (section.questions?.[i]?.questionNumber || i + 1);
    const individualMarks =
      targetQuestion && i === 0
        ? Number(targetQuestion.marks) || marksPerQ
        : Number(section.questions?.[i]?.marks) || marksPerQ;

    const cleanPrompt = String(rq.prompt || rq.question || '')
      .replace(/^\s*(?:Q\.?\s*\d+|\d+[).:-])\s*/i, '')
      .trim();

    const citation = sanitizeCitation(
      rq.sourceChapterNumber,
      rq.sourcePage,
      chapterMap,
      validPagesByChapter
    );

    let options = [];
    let correctOption = '';
    if (qType === 'MCQ') {
      const mcq = normalizeMcqOptions(rq.options, rq.correctOption);
      options = mcq.options;
      correctOption = mcq.correctOption;
    } else if (qType === 'TRUE_FALSE') {
      const rawAns = String(rq.correctOption || rq.answerText || 'True').trim();
      correctOption = /false|غلط/i.test(rawAns) ? 'False' : 'True';
    }

    builtQuestions.push({
      questionId: qId,
      questionNumber: qNum,
      questionType: qType,
      prompt: cleanPrompt,
      marks: individualMarks,
      difficulty: ['Easy', 'Medium', 'Hard'].includes(rq.difficulty) ? rq.difficulty : difficulty,
      options,
      answerLines: targetQuestion?.answerLines ?? meta.defaultAnswerLines,
      sourceChapterNumber: citation.sourceChapterNumber,
      sourceChapterTitle: citation.sourceChapterTitle,
      sourcePage: citation.sourcePage
    });

    builtAnswers.push({
      questionId: qId,
      sectionId: section.sectionId,
      sectionTitle: section.title,
      questionNumber: qNum,
      questionType: qType,
      marks: individualMarks,
      correctOption,
      answerText: String(rq.answerText || (correctOption ? `Correct Answer: ${correctOption}` : '')).trim(),
      markingGuidance: String(
        rq.markingGuidance ||
          `Award ${individualMarks} mark(s) for accurate textbook-aligned response.`
      ).trim(),
      sourceChapterTitle: citation.sourceChapterTitle,
      sourcePage: citation.sourcePage
    });
  }

  return {
    questions: builtQuestions,
    answerEntries: builtAnswers,
    modelUsed: cfg.model
  };
}
