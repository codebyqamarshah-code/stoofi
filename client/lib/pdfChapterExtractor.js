import { extractText } from 'unpdf';

const ALLOWED_PDF_MIMES = new Set([
  'application/pdf',
  'application/x-pdf',
  'application/acrobat',
  'applications/vnd.pdf',
  'text/pdf',
  'text/x-pdf'
]);

const ROMAN_MAP = {
  I: 1, II: 2, III: 3, IV: 4, V: 5,
  VI: 6, VII: 7, VIII: 8, IX: 9, X: 10,
  XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15,
  XVI: 16, XVII: 17, XVIII: 18, XIX: 19, XX: 20
};

const WORD_NUM_MAP = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  اول: 1, دوم: 2, سوم: 3, چہارم: 4, پنجم: 5,
  ششم: 6, ہفتم: 7, ہشتم: 8, نہم: 9, دہم: 10
};

function convertUrduDigits(str = '') {
  return String(str).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function parseChapterNumberToken(rawToken, fallbackNum) {
  if (!rawToken) return fallbackNum;
  const cleaned = convertUrduDigits(String(rawToken).trim());
  if (/^\d+$/.test(cleaned)) {
    const n = parseInt(cleaned, 10);
    return n > 0 && n <= 200 ? n : fallbackNum;
  }
  const upper = cleaned.toUpperCase();
  if (ROMAN_MAP[upper]) return ROMAN_MAP[upper];
  const lower = cleaned.toLowerCase();
  if (WORD_NUM_MAP[lower]) return WORD_NUM_MAP[lower];
  return fallbackNum;
}

/**
 * Validates PDF file extension, MIME type, file size, and binary %PDF- magic header.
 */
export function validatePdfUpload({ buffer, fileName = '', mimeType = '', maxBytes = 25 * 1024 * 1024 }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { valid: false, error: 'Uploaded PDF file is empty or missing.' };
  }

  const cleanName = String(fileName || '').trim();
  if (!cleanName || !/\.pdf$/i.test(cleanName)) {
    return { valid: false, error: 'Invalid file extension. Only .pdf textbook files are permitted.' };
  }

  if (mimeType && !ALLOWED_PDF_MIMES.has(String(mimeType).toLowerCase().trim())) {
    return {
      valid: false,
      error: `Invalid file MIME type (${mimeType}). Only application/pdf files are accepted.`
    };
  }

  if (buffer.length > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      error: `PDF file size (${(buffer.length / (1024 * 1024)).toFixed(1)} MB) exceeds the ${maxMb} MB maximum limit.`
    };
  }

  const headerProbe = buffer.subarray(0, Math.min(1024, buffer.length)).toString('latin1');
  if (!headerProbe.includes('%PDF-')) {
    return {
      valid: false,
      error: 'Invalid PDF file signature. The uploaded file is not a valid PDF document.'
    };
  }

  return { valid: true, error: null };
}

function sanitizePageText(raw = '') {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countReadableChars(text = '') {
  const matches = String(text || '').match(/[A-Za-z0-9\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g);
  return matches ? matches.length : 0;
}

/**
 * Extracts page-by-page text from a PDF buffer and detects scanned/image-only PDFs.
 */
export async function extractPagesFromPdfBuffer(buffer) {
  // Clone bytes into a standalone Uint8Array because PDF.js transfers/detaches its ArrayBuffer
  const uint8 = new Uint8Array(buffer);
  const extracted = await extractText(uint8, { mergePages: false });

  const rawPages = Array.isArray(extracted?.text)
    ? extracted.text
    : typeof extracted?.text === 'string'
      ? [extracted.text]
      : [];

  const totalPages = Number(extracted?.totalPages) || rawPages.length || 0;
  const pages = [];
  let totalCharacters = 0;
  let totalReadableChars = 0;

  for (let i = 0; i < Math.max(totalPages, rawPages.length); i++) {
    const cleaned = sanitizePageText(rawPages[i] || '');
    const readable = countReadableChars(cleaned);
    totalCharacters += cleaned.length;
    totalReadableChars += readable;
    pages.push({
      pageNumber: i + 1,
      text: cleaned,
      readableChars: readable
    });
  }

  const avgReadablePerPage = totalPages > 0 ? totalReadableChars / totalPages : 0;
  const isScannedOrEmpty =
    totalPages === 0 ||
    totalReadableChars < 50 ||
    (totalPages >= 3 && avgReadablePerPage < 18);

  return {
    totalPages: pages.length,
    totalCharacters,
    totalReadableChars,
    avgReadablePerPage,
    isScannedOrEmpty,
    pages
  };
}

/**
 * Extensible OCR workflow for scanned / image-only PDFs.
 * Supports Gemini Multimodal PDF OCR when GEMINI_API_KEY is configured and file size <= 15 MB,
 * or external OCR webhook via OCR_SERVICE_URL. Never fabricates text if OCR fails or is unavailable.
 */
export async function runExtensiblePdfOcr({ buffer, maxOcrBytes = 15 * 1024 * 1024 }) {
  const externalOcrUrl = String(process.env.OCR_SERVICE_URL || '').trim();
  if (externalOcrUrl) {
    const res = await fetch(externalOcrUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/pdf',
        ...(process.env.OCR_SERVICE_API_KEY
          ? { Authorization: `Bearer ${process.env.OCR_SERVICE_API_KEY}` }
          : {})
      },
      body: buffer
    });
    if (!res.ok) {
      throw new Error(`External OCR service returned HTTP ${res.status}.`);
    }
    const data = await res.json();
    if (!Array.isArray(data?.pages) || data.pages.length === 0) {
      throw new Error('External OCR service returned no readable text pages.');
    }
    return data.pages.map((p, idx) => ({
      pageNumber: Number(p.pageNumber) || idx + 1,
      text: sanitizePageText(p.text || ''),
      readableChars: countReadableChars(p.text || '')
    }));
  }

  const geminiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const model = String(process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  if (!geminiKey) {
    throw new Error('GEMINI_API_KEY is not configured for AI Vision OCR extraction.');
  }
  if (buffer.length > maxOcrBytes) {
    throw new Error(
      `Scanned PDF is ${(buffer.length / (1024 * 1024)).toFixed(1)} MB; built-in AI Vision OCR supports scanned PDFs up to ${Math.round(maxOcrBytes / (1024 * 1024))} MB. Configure OCR_SERVICE_URL or upload a searchable PDF.`
    );
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const prompt =
    'Extract the verbatim readable text from this scanned textbook PDF page by page. ' +
    'Return ONLY valid JSON of the form {"pages":[{"pageNumber":1,"text":"..."}]} with no markdown fences and no invented text. ' +
    'If the document is unreadable, return {"pages":[]}.';

  const ocrTimeoutMs = Math.min(
    Math.max(Number(process.env.GEMINI_REQUEST_TIMEOUT_MS || 45000) || 45000, 1000),
    120000
  );
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), ocrTimeoutMs);

  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: buffer.toString('base64')
                }
              },
              { text: prompt }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      }),
      signal: controller.signal
    });
  } catch (fetchErr) {
    if (fetchErr?.name === 'AbortError' || controller.signal.aborted) {
      throw new Error(`Gemini OCR request timed out after ${Math.round(ocrTimeoutMs / 1000)}s.`);
    }
    const safeMsg = String(fetchErr?.message || 'Network failure').split(geminiKey).join('[REDACTED]');
    throw new Error(`Gemini OCR network error: ${safeMsg}`);
  } finally {
    clearTimeout(timeoutHandle);
  }

  if (!res.ok) {
    const errTxt = (await res.text().catch(() => '')).split(geminiKey).join('[REDACTED]');
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Gemini OCR authentication failed (${res.status}): verify GEMINI_API_KEY.`);
    }
    if (res.status === 429) {
      throw new Error(`Gemini OCR rate limit exceeded (429): ${errTxt.slice(0, 180)}`);
    }
    throw new Error(`Gemini OCR request failed (${res.status}): ${errTxt.slice(0, 180)}`);
  }

  const payload = await res.json();
  const rawParts = payload?.candidates?.[0]?.content?.parts || [];
  const textOut = rawParts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n')
    .trim();

  let parsed = null;
  try {
    parsed = JSON.parse(textOut);
  } catch {
    const match = textOut.match(/\{[\s\S]*\}/);
    if (match) parsed = JSON.parse(match[0]);
  }

  const ocrPages = Array.isArray(parsed?.pages) ? parsed.pages : [];
  const cleanedPages = ocrPages
    .map((p, idx) => ({
      pageNumber: Number(p?.pageNumber) || idx + 1,
      text: sanitizePageText(p?.text || ''),
      readableChars: countReadableChars(p?.text || '')
    }))
    .filter((p) => p.readableChars > 0);

  const totalReadable = cleanedPages.reduce((s, p) => s + p.readableChars, 0);
  if (cleanedPages.length === 0 || totalReadable < 50) {
    throw new Error('OCR could not extract sufficient readable text from this scanned PDF.');
  }

  return cleanedPages;
}

// ─────────────────────────────────────────────────────────────────────────────
// Chapter Boundary Detection & Text Chunking
// ─────────────────────────────────────────────────────────────────────────────

function isLikelyTocLine(line = '') {
  // e.g. "Chapter 1: Measurements ............ 12" or "Unit 2 Vectors   25"
  if (/\.{3,}\s*\d+\s*$/.test(line)) return true;
  if (/\s{4,}\d{1,4}\s*$/.test(line)) return true;
  return false;
}

function isTocPage(pageText = '', pageNumber = 1) {
  if (pageNumber > 12) return false;
  const lines = pageText.split('\n').map((l) => l.trim()).filter(Boolean);
  const headText = lines.slice(0, 6).join(' ').toLowerCase();
  if (/\b(table of contents|contents|فہرست)\b/.test(headText)) return true;

  let chapterLikeLines = 0;
  let dottedLines = 0;
  for (const l of lines) {
    if (/^(?:chapter|unit|module|باب|یونٹ|سبق)\b/i.test(l)) chapterLikeLines++;
    if (isLikelyTocLine(l)) dottedLines++;
  }
  return chapterLikeLines >= 3 || dottedLines >= 4;
}

const HEADING_REGEX_EN =
  /^(?:CHAPTER|Chapter|UNIT|Unit|MODULE|Module|LESSON|Lesson)\s*(?:No\.?|#)?\s*(\d{1,3}|[IVXLCDM]{1,6}|One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve)\b\s*[:.\-–—]?\s*(.*)$/i;

const HEADING_REGEX_UR =
  /^(?:باب|یونٹ|سبق)\s*(?:نمبر)?\s*(\d{1,3}|[۰-۹]{1,3}|اول|دوم|سوم|چہارم|پنجم|ششم|ہفتم|ہشتم|نہم|دہم)\s*[:.\-–—]?\s*(.*)$/;

function extractHeadingFromPage(page) {
  if (!page?.text || isTocPage(page.text, page.pageNumber)) return null;

  const lines = page.text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // Inspect top 10 lines of the page for chapter headings
  const scanLimit = Math.min(lines.length, 10);
  for (let i = 0; i < scanLimit; i++) {
    const line = lines[i];
    if (line.length > 120 || isLikelyTocLine(line)) continue;

    const mEn = line.match(HEADING_REGEX_EN);
    const mUr = !mEn ? line.match(HEADING_REGEX_UR) : null;
    const match = mEn || mUr;
    if (!match) continue;

    const rawNum = match[1];
    let titlePart = String(match[2] || '').trim().replace(/\s+\d{1,4}$/, '').trim();

    // Handle two-line chapter heading where line 1 is "CHAPTER 1" and line 2 is "MEASUREMENTS"
    if (!titlePart && i + 1 < Math.min(lines.length, scanLimit + 2)) {
      const nextLine = lines[i + 1];
      if (
        nextLine &&
        nextLine.length >= 2 &&
        nextLine.length <= 95 &&
        !isLikelyTocLine(nextLine) &&
        !/^(?:chapter|unit|module|page)\b/i.test(nextLine)
      ) {
        titlePart = nextLine;
      }
    }

    const chapterNum = parseChapterNumberToken(rawNum, null);
    if (!chapterNum) continue;

    return {
      chapterNumber: chapterNum,
      title: titlePart || `Chapter ${chapterNum}`,
      pageNumber: page.pageNumber
    };
  }

  return null;
}

export function extractKeyTopicsFromText(text = '', maxTopics = 8) {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.replace(/^\[Page\s+\d+\]\s*/i, '').trim())
    .filter(Boolean);

  const topics = [];
  const seen = new Set();

  for (const line of lines) {
    // Numbered subheadings like "1.1 Physical Quantities" or "2.3 Scalar Product"
    const subMatch = line.match(/^(?:\d+\.\d+(?:\.\d+)?)\s+([A-Za-z\u0600-\u06FF][^\n]{3,65})$/);
    if (subMatch) {
      const clean = subMatch[1].trim().replace(/[.:;,-]+$/, '');
      const key = clean.toLowerCase();
      if (clean.length >= 4 && !seen.has(key)) {
        seen.add(key);
        topics.push(clean);
      }
    }
    if (topics.length >= maxTopics) break;
  }

  return topics;
}

export function buildChapterChunks(pagesSlice = [], maxChunkChars = 3500) {
  const chunks = [];
  let currentTextParts = [];
  let currentChars = 0;
  let chunkStartPage = pagesSlice[0]?.pageNumber || 1;
  let chunkEndPage = chunkStartPage;

  const flushChunk = () => {
    const joined = currentTextParts.join('\n\n').trim();
    if (!joined) return;
    chunks.push({
      chunkIndex: chunks.length + 1,
      startPage: chunkStartPage,
      endPage: chunkEndPage,
      text: joined,
      charCount: joined.length
    });
    currentTextParts = [];
    currentChars = 0;
  };

  for (const pg of pagesSlice) {
    const pageBody = String(pg.text || '').trim();
    if (!pageBody) continue;
    const taggedPage = `[Page ${pg.pageNumber}]\n${pageBody}`;

    if (taggedPage.length <= maxChunkChars) {
      if (currentChars + taggedPage.length > maxChunkChars && currentTextParts.length > 0) {
        flushChunk();
        chunkStartPage = pg.pageNumber;
      }
      if (currentTextParts.length === 0) {
        chunkStartPage = pg.pageNumber;
      }
      currentTextParts.push(taggedPage);
      currentChars += taggedPage.length;
      chunkEndPage = pg.pageNumber;
    } else {
      // Split unusually dense single page by paragraphs
      if (currentTextParts.length > 0) flushChunk();
      const paragraphs = pageBody.split(/\n{2,}|\n/);
      let buf = `[Page ${pg.pageNumber}]\n`;
      for (const para of paragraphs) {
        if ((buf + para + '\n').length > maxChunkChars && buf.trim().length > 20) {
          chunks.push({
            chunkIndex: chunks.length + 1,
            startPage: pg.pageNumber,
            endPage: pg.pageNumber,
            text: buf.trim(),
            charCount: buf.trim().length
          });
          buf = `[Page ${pg.pageNumber} cont.]\n${para}\n`;
        } else {
          buf += `${para}\n`;
        }
      }
      if (buf.trim()) {
        chunks.push({
          chunkIndex: chunks.length + 1,
          startPage: pg.pageNumber,
          endPage: pg.pageNumber,
          text: buf.trim(),
          charCount: buf.trim().length
        });
      }
      chunkStartPage = pg.pageNumber + 1;
      chunkEndPage = pg.pageNumber + 1;
    }
  }

  flushChunk();
  return chunks;
}

export function buildChaptersFromPageBoundaries(pages = [], rawBoundaries = [], isManuallyEdited = false) {
  const totalPages = pages.length || 1;
  const pageMap = new Map(pages.map((p) => [p.pageNumber, p]));

  const normalized = rawBoundaries
    .map((b, idx) => {
      const startPage = Math.max(1, Math.min(totalPages, parseInt(b.startPage, 10) || 1));
      const endPage = Math.max(startPage, Math.min(totalPages, parseInt(b.endPage, 10) || totalPages));
      const chapterNumber = parseInt(b.chapterNumber, 10) || idx + 1;
      const title = String(b.title || `Chapter ${chapterNumber}`).trim() || `Chapter ${chapterNumber}`;
      return {
        chapterNumber,
        chapterLabel: b.chapterLabel || `Chapter ${chapterNumber}`,
        title,
        startPage,
        endPage
      };
    })
    .sort((a, b) => a.startPage - b.startPage || a.chapterNumber - b.chapterNumber);

  return normalized.map((item, idx) => {
    const slice = [];
    for (let p = item.startPage; p <= item.endPage; p++) {
      const pg = pageMap.get(p);
      if (pg) slice.push(pg);
    }

    const chunks = buildChapterChunks(slice, 3500);
    const fullText = slice
      .filter((p) => p.text)
      .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
      .join('\n\n');
    const plainWords = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;
    const keyTopics = extractKeyTopicsFromText(fullText, 8);
    const previewSnippet = slice
      .map((p) => p.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260);

    return {
      chapterNumber: item.chapterNumber || idx + 1,
      chapterLabel: item.chapterLabel || `Chapter ${item.chapterNumber || idx + 1}`,
      title: item.title,
      startPage: item.startPage,
      endPage: item.endPage,
      summary: previewSnippet ? `${previewSnippet}${previewSnippet.length >= 260 ? '...' : ''}` : '',
      keyTopics,
      characterCount: fullText.length,
      wordCount: plainWords,
      isManuallyEdited,
      chunks,
      fullText
    };
  });
}

/**
 * Automatically detects chapters, headings, page boundaries, and chunks from extracted PDF pages.
 */
export function detectChaptersFromPages(pages = []) {
  const totalPages = pages.length;
  if (totalPages === 0) return [];

  const candidates = [];
  const seenChapterNumbers = new Map();

  for (const page of pages) {
    const heading = extractHeadingFromPage(page);
    if (!heading) continue;

    // Ignore repeated running headers on subsequent pages for the exact same chapter number
    if (seenChapterNumbers.has(heading.chapterNumber)) {
      const prev = seenChapterNumbers.get(heading.chapterNumber);
      const prevNorm = prev.title.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, '');
      const currNorm = heading.title.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, '');
      if (
        prevNorm === currNorm ||
        heading.title === `Chapter ${heading.chapterNumber}` ||
        page.pageNumber - prev.pageNumber <= 25
      ) {
        continue;
      }
    }

    seenChapterNumbers.set(heading.chapterNumber, heading);
    candidates.push(heading);
  }

  // Sort by page order and require monotonically non-decreasing pages
  candidates.sort((a, b) => a.pageNumber - b.pageNumber);

  if (candidates.length >= 1) {
    const boundaries = candidates.map((c, idx) => {
      const next = candidates[idx + 1];
      const endPage = next ? Math.max(c.pageNumber, next.pageNumber - 1) : totalPages;
      return {
        chapterNumber: c.chapterNumber || idx + 1,
        chapterLabel: `Chapter ${c.chapterNumber || idx + 1}`,
        title: c.title,
        startPage: c.pageNumber,
        endPage
      };
    });
    return buildChaptersFromPageBoundaries(pages, boundaries, false);
  }

  // Fallback when PDF has no explicit "Chapter X" headings: group into clean page units
  if (totalPages <= 12) {
    return buildChaptersFromPageBoundaries(
      pages,
      [
        {
          chapterNumber: 1,
          chapterLabel: 'Chapter 1',
          title: `Main Study Unit (Pages 1–${totalPages})`,
          startPage: 1,
          endPage: totalPages
        }
      ],
      false
    );
  }

  const pagesPerUnit = 10;
  const fallbackBoundaries = [];
  let unitNum = 1;
  for (let start = 1; start <= totalPages; start += pagesPerUnit) {
    const end = Math.min(totalPages, start + pagesPerUnit - 1);
    fallbackBoundaries.push({
      chapterNumber: unitNum,
      chapterLabel: `Unit ${unitNum}`,
      title: `Study Section ${unitNum} (Pages ${start}–${end})`,
      startPage: start,
      endPage: end
    });
    unitNum++;
  }

  return buildChaptersFromPageBoundaries(pages, fallbackBoundaries, false);
}
