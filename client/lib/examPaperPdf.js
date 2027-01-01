import { jsPDF } from 'jspdf';
import * as jspdfLib from 'jspdf';
import { PAK_ROYAL_COLLEGE_LOGO } from './pakRoyalCollegeLogo.js';

function createPdfDoc(options = { orientation: 'portrait', unit: 'mm', format: 'a4' }) {
  const Constructor = jspdfLib.jsPDF || jspdfLib.default?.jsPDF || jspdfLib.default || jsPDF;
  return new Constructor(options);
}

function containsUrduUnicode(str = '') {
  return /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(String(str || ''));
}

function escapeHtml(str = '') {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatExamDate(rawDate) {
  if (!rawDate) return new Date().toLocaleDateString('en-GB');
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return String(rawDate);
  return d.toLocaleDateString('en-GB');
}

/**
 * Generates an official A4 Student Examination Paper jsPDF instance.
 * STRICT GUARANTEE: Never reads or embeds any Answer Key, correctOption, answerText, or markingGuidance.
 */
export function buildExamPaperPdfDoc({ paper, institution = {}, showAnswerLines = true }) {
  const doc = createPdfDoc({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 18;

  const schoolName = String(institution.schoolName || 'PAK ROYAL COLLEGE SHARAQPUR').toUpperCase();
  const schoolAddress = String(
    institution.address || 'Lal Puli Stop Main Jaranwala Road Sharaqpur Sharif'
  );
  const examHeading = `${paper.examType || 'Examination'}${paper.academicSession ? ` (${paper.academicSession})` : ''}`;

  let y = 14;

  const ensureSpace = (neededMm = 14) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 16;
    }
  };

  // ── 1. Institutional Header Box ──
  doc.setDrawColor(8, 74, 134);
  doc.setLineWidth(0.5);
  doc.roundedRect(marginX, y, contentWidth, 28, 2, 2);

  try {
    if (PAK_ROYAL_COLLEGE_LOGO) {
      doc.addImage(PAK_ROYAL_COLLEGE_LOGO, 'PNG', marginX + 3, y + 3, 22, 22);
    }
  } catch {
    // Logo optional in headless environments
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(schoolName, pageWidth / 2 + 6, y + 9, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(schoolAddress.slice(0, 95), pageWidth / 2 + 6, y + 14.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(8, 74, 134);
  doc.text(examHeading.toUpperCase(), pageWidth / 2 + 6, y + 20.5, { align: 'center' });

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(String(paper.paperTitle || `${paper.subject} Examination Paper`), pageWidth / 2 + 6, y + 25.5, {
    align: 'center'
  });

  y += 32;

  // ── 2. Examination Metadata Strip ──
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentWidth, 16, 1.5, 1.5, 'FD');

  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);

  const classLabel = `${paper.className || 'N/A'}${paper.section ? ` (${paper.section})` : ''}`;
  doc.setFont('helvetica', 'bold');
  doc.text('Class / Program:', marginX + 3, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(classLabel, marginX + 31, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.text('Subject:', marginX + 86, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(String(paper.subject || 'N/A'), marginX + 101, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.text('Date:', marginX + 145, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(formatExamDate(paper.examDate), marginX + 155, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.text('Academic Session:', marginX + 3, y + 12.5);
  doc.setFont('helvetica', 'normal');
  doc.text(String(paper.academicSession || 'Current'), marginX + 33, y + 12.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Time Allowed:', marginX + 86, y + 12.5);
  doc.setFont('helvetica', 'normal');
  doc.text(String(paper.duration || '90 Minutes'), marginX + 110, y + 12.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Total Marks:', marginX + 145, y + 12.5);
  doc.setFont('helvetica', 'bold');
  doc.text(String(paper.totalMarks || 0), marginX + 166, y + 12.5);

  y += 19.5;

  // ── 3. Student Name & Roll Number Box ──
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(marginX, y, contentWidth, 10, 1.5, 1.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text('Student Name: _______________________________________', marginX + 3, y + 6.5);
  doc.text('Roll No: ________________________', marginX + 118, y + 6.5);
  y += 13.5;

  // ── 4. General Instructions ──
  const instructions = Array.isArray(paper.generalInstructions) && paper.generalInstructions.length > 0
    ? paper.generalInstructions
    : [
        'Attempt all questions carefully according to section instructions.',
        'Write neat, legible answers and show complete steps where applicable.'
      ];

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(8, 74, 134);
  doc.text('GENERAL INSTRUCTIONS:', marginX, y);
  y += 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  for (const inst of instructions) {
    const wrapped = doc.splitTextToSize(`• ${inst}`, contentWidth - 2);
    ensureSpace(wrapped.length * 3.8 + 2);
    doc.text(wrapped, marginX + 1, y);
    y += wrapped.length * 3.8;
  }

  y += 2;
  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5;

  // ── 5. Sections & Questions (Strictly Student Exam View — NO Answers) ──
  const sections = Array.isArray(paper.sections) ? paper.sections : [];

  for (let sIdx = 0; sIdx < sections.length; sIdx++) {
    const sec = sections[sIdx];
    const qList = Array.isArray(sec.questions) ? sec.questions : [];
    const secMarks = qList.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

    ensureSpace(16);

    // Section Banner
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentWidth, 8.5, 1.2, 1.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(15, 23, 42);
    doc.text(String(sec.title || `Section ${sIdx + 1}`).toUpperCase(), marginX + 3, y + 5.7);

    const marksSummary = `[${qList.length} × ${sec.marksPerQuestion || qList[0]?.marks || 1} = ${secMarks} Marks]`;
    doc.setFontSize(8.8);
    doc.setTextColor(8, 74, 134);
    doc.text(marksSummary, pageWidth - marginX - 3, y + 5.7, { align: 'right' });
    y += 11.5;

    if (sec.instruction) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.3);
      doc.setTextColor(71, 85, 105);
      const instLines = doc.splitTextToSize(`Note: ${sec.instruction}`, contentWidth - 2);
      ensureSpace(instLines.length * 3.8 + 2);
      doc.text(instLines, marginX + 1, y);
      y += instLines.length * 3.8 + 2;
    }

    for (let qIdx = 0; qIdx < qList.length; qIdx++) {
      const q = qList[qIdx];
      const qNumLabel = `Q${q.questionNumber || qIdx + 1}.`;
      const marksTag = `(${q.marks} ${Number(q.marks) === 1 ? 'Mark' : 'Marks'})`;

      const promptLines = doc.splitTextToSize(String(q.prompt || ''), contentWidth - 28);
      const isMcq = q.questionType === 'MCQ' && Array.isArray(q.options) && q.options.length > 0;
      const linesNeeded = showAnswerLines && !isMcq ? Math.min(14, Math.max(0, Number(q.answerLines) || 0)) : 0;
      const estimatedHeight = promptLines.length * 4.5 + (isMcq ? 14 : 0) + linesNeeded * 5.2 + 5;

      ensureSpace(Math.min(60, estimatedHeight));

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(qNumLabel, marginX + 1, y);

      doc.setFont('helvetica', 'normal');
      doc.text(promptLines, marginX + 11, y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.3);
      doc.setTextColor(71, 85, 105);
      doc.text(marksTag, pageWidth - marginX - 1, y, { align: 'right' });

      y += promptLines.length * 4.5 + 1.5;

      if (isMcq) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(30, 41, 59);

        const colWidth = (contentWidth - 14) / 2;
        for (let oIdx = 0; oIdx < q.options.length; oIdx += 2) {
          const optLeft = q.options[oIdx];
          const optRight = q.options[oIdx + 1];
          const leftWrapped = doc.splitTextToSize(`(${optLeft.label}) ${optLeft.text}`, colWidth - 3);
          const rightWrapped = optRight
            ? doc.splitTextToSize(`(${optRight.label}) ${optRight.text}`, colWidth - 3)
            : [];
          const rowLines = Math.max(leftWrapped.length, rightWrapped.length, 1);

          ensureSpace(rowLines * 4.2 + 1.5);
          doc.text(leftWrapped, marginX + 11, y);
          if (optRight) {
            doc.text(rightWrapped, marginX + 11 + colWidth, y);
          }
          y += rowLines * 4.2 + 1;
        }
        y += 1.5;
      } else if (q.questionType === 'TRUE_FALSE') {
        ensureSpace(6);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.6);
        doc.setTextColor(51, 65, 85);
        doc.text('[   ] True       [   ] False', marginX + 11, y + 2);
        y += 6;
      } else if (linesNeeded > 0) {
        doc.setDrawColor(203, 213, 225);
        doc.setLineDashPattern([1, 1.2], 0);
        for (let ln = 0; ln < linesNeeded; ln++) {
          ensureSpace(5.5);
          doc.line(marginX + 11, y + 3.5, pageWidth - marginX - 2, y + 3.5);
          y += 5.2;
        }
        doc.setLineDashPattern([], 0);
        y += 1.5;
      } else {
        y += 2.5;
      }
    }

    y += 3;
  }

  // ── 6. Page Numbers & Institutional Footer ──
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${schoolName} — ${paper.subject || ''} (${paper.className || ''})`, marginX, pageHeight - 7.5);
    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, { align: 'right' });
  }

  return doc;
}

/**
 * Generates a Separate Confidential Teacher Answer Key & Marking Scheme jsPDF instance.
 */
export function buildAnswerKeyPdfDoc({ paper, answerKey, institution = {} }) {
  const doc = createPdfDoc({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 18;

  const schoolName = String(institution.schoolName || 'PAK ROYAL COLLEGE SHARAQPUR').toUpperCase();
  let y = 14;

  const ensureSpace = (neededMm = 14) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 16;
    }
  };

  // Confidential Header
  doc.setFillColor(8, 74, 134);
  doc.roundedRect(marginX, y, contentWidth, 22, 2, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(`${schoolName} — OFFICIAL ANSWER KEY`, pageWidth / 2, y + 8, { align: 'center' });

  doc.setFontSize(9.5);
  doc.text(
    `${paper.paperTitle || paper.subject} | ${paper.className || ''} | Total Marks: ${paper.totalMarks || 0}`,
    pageWidth / 2,
    y + 14,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('CONFIDENTIAL — FOR AUTHORIZED FACULTY & EXAMINERS ONLY', pageWidth / 2, y + 19, {
    align: 'center'
  });

  y += 27;

  // Marks Distribution Summary
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('MARKS DISTRIBUTION SUMMARY', marginX, y);
  y += 4;

  const sections = Array.isArray(paper.sections) ? paper.sections : [];
  for (const sec of sections) {
    const qCount = sec.questions?.length || 0;
    const secTotal = (sec.questions || []).reduce((s, q) => s + (Number(q.marks) || 0), 0);
    ensureSpace(6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `• ${sec.title}: ${qCount} question(s) — Subtotal: ${secTotal} Marks`,
      marginX + 2,
      y
    );
    y += 4.8;
  }

  y += 2;
  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  // Map questions & answer entries
  const entries = Array.isArray(answerKey?.entries) ? answerKey.entries : [];
  const entryMap = new Map(entries.map((e) => [String(e.questionId), e]));

  for (const sec of sections) {
    ensureSpace(12);
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(marginX, y, contentWidth, 7.5, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(8, 74, 134);
    doc.text(String(sec.title || 'Section').toUpperCase(), marginX + 3, y + 5.2);
    y += 10.5;

    for (const q of sec.questions || []) {
      const ans = entryMap.get(String(q.questionId)) || {};
      const qHeader = `Q${q.questionNumber}. ${q.prompt}`;
      const headerLines = doc.splitTextToSize(qHeader, contentWidth - 22);

      const answerLineStr =
        q.questionType === 'MCQ'
          ? `Correct Option: (${ans.correctOption || 'A'}) — ${
              (q.options || []).find((o) => o.label === (ans.correctOption || 'A'))?.text || ans.answerText || ''
            }`
          : `Suggested Answer: ${ans.answerText || 'Refer to textbook marking rubric.'}`;

      const ansLines = doc.splitTextToSize(answerLineStr, contentWidth - 8);
      const guideLines = ans.markingGuidance
        ? doc.splitTextToSize(`Marking Guidance: ${ans.markingGuidance}`, contentWidth - 8)
        : [];
      const sourceText =
        q.sourceChapterTitle || ans.sourceChapterTitle
          ? `Verified Source: ${q.sourceChapterTitle || ans.sourceChapterTitle}${
              q.sourcePage || ans.sourcePage ? ` (Page ${q.sourcePage || ans.sourcePage})` : ''
            }`
          : '';

      const blockHeight =
        headerLines.length * 4.3 +
        ansLines.length * 4.2 +
        guideLines.length * 4 +
        (sourceText ? 4.5 : 0) +
        6;

      ensureSpace(Math.min(70, blockHeight));

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(headerLines, marginX + 1, y);
      doc.text(`[${q.marks}M]`, pageWidth - marginX - 1, y, { align: 'right' });
      y += headerLines.length * 4.3 + 1;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 122, 82);
      doc.text(ansLines, marginX + 5, y);
      y += ansLines.length * 4.2 + 0.8;

      if (guideLines.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(71, 85, 105);
        doc.text(guideLines, marginX + 5, y);
        y += guideLines.length * 4 + 0.8;
      }

      if (sourceText) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.8);
        doc.setTextColor(100, 116, 139);
        doc.text(sourceText, marginX + 5, y);
        y += 4.2;
      }

      y += 3;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(185, 28, 28);
    doc.text('CONFIDENTIAL TEACHER ANSWER KEY — DO NOT DISTRIBUTE TO STUDENTS', marginX, pageHeight - 7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, { align: 'right' });
  }

  return doc;
}

/**
 * Builds clean A4 Print HTML for either the Student Exam Paper (isAnswerKey=false) or Separate Answer Key (isAnswerKey=true).
 * Supports both English and RTL Urdu typography natively in browser print / Save-as-PDF.
 */
export function buildPrintablePaperHtml({
  paper,
  answerKey = null,
  institution = {},
  isAnswerKey = false,
  showAnswerLines = true
}) {
  const isUrdu =
    paper.language === 'Urdu' ||
    containsUrduUnicode(paper.paperTitle) ||
    (paper.sections || []).some((s) => (s.questions || []).some((q) => containsUrduUnicode(q.prompt)));

  const schoolName = escapeHtml(institution.schoolName || 'Pak Royal College Sharaqpur');
  const schoolAddress = escapeHtml(
    institution.address || 'Lal Puli Stop Main Jaranwala Road Sharaqpur Sharif'
  );
  const logoSrc = institution.schoolLogo || '/pak-royal-college-logo.png';
  const entryMap = new Map(
    (answerKey?.entries || []).map((e) => [String(e.questionId), e])
  );

  const sectionsHtml = (paper.sections || [])
    .map((sec) => {
      const qList = sec.questions || [];
      const secMarks = qList.reduce((s, q) => s + (Number(q.marks) || 0), 0);

      const questionsHtml = qList
        .map((q) => {
          const isMcq = q.questionType === 'MCQ' && Array.isArray(q.options) && q.options.length > 0;
          const ans = isAnswerKey ? entryMap.get(String(q.questionId)) || {} : null;

          if (isAnswerKey) {
            const ansSummary = isMcq
              ? `<strong>Correct Option: (${escapeHtml(ans.correctOption || 'A')})</strong> — ${escapeHtml(
                  (q.options || []).find((o) => o.label === (ans.correctOption || 'A'))?.text || ans.answerText || ''
                )}`
              : `<strong>Suggested Answer:</strong> ${escapeHtml(ans.answerText || '')}`;

            return `
              <div class="q-block">
                <div class="q-row">
                  <div><strong>Q${q.questionNumber}.</strong> ${escapeHtml(q.prompt)}</div>
                  <div class="q-marks">[${q.marks} Marks]</div>
                </div>
                <div class="ans-box">
                  <div>${ansSummary}</div>
                  ${ans.markingGuidance ? `<div class="guide"><strong>Marking Guidance:</strong> ${escapeHtml(ans.markingGuidance)}</div>` : ''}
                  ${q.sourceChapterTitle ? `<div class="source">Source: ${escapeHtml(q.sourceChapterTitle)}${q.sourcePage ? ` (Page ${q.sourcePage})` : ''}</div>` : ''}
                </div>
              </div>
            `;
          }

          const optionsHtml = isMcq
            ? `<div class="mcq-grid">${q.options
                .map(
                  (opt) =>
                    `<div class="mcq-opt"><span class="opt-circle">${escapeHtml(opt.label)}</span> ${escapeHtml(opt.text)}</div>`
                )
                .join('')}</div>`
            : q.questionType === 'TRUE_FALSE'
              ? `<div class="tf-row">[ &nbsp; ] True &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; [ &nbsp; ] False</div>`
              : showAnswerLines && Number(q.answerLines) > 0
                ? `<div class="lines-wrap">${Array.from({ length: Math.min(12, Number(q.answerLines)) })
                    .map(() => '<div class="ans-line"></div>')
                    .join('')}</div>`
                : '';

          return `
            <div class="q-block">
              <div class="q-row">
                <div><strong>Q${q.questionNumber}.</strong> ${escapeHtml(q.prompt)}</div>
                <div class="q-marks">(${q.marks})</div>
              </div>
              ${optionsHtml}
            </div>
          `;
        })
        .join('');

      return `
        <div class="sec-wrap">
          <div class="sec-header">
            <span>${escapeHtml(sec.title)}</span>
            <span>[${qList.length} &times; ${sec.marksPerQuestion || qList[0]?.marks || 1} = ${secMarks} Marks]</span>
          </div>
          ${!isAnswerKey && sec.instruction ? `<div class="sec-note">Note: ${escapeHtml(sec.instruction)}</div>` : ''}
          ${questionsHtml}
        </div>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="${isUrdu ? 'ur' : 'en'}" dir="${isUrdu ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(paper.paperTitle || 'Examination Paper')}${isAnswerKey ? ' - Answer Key' : ''}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: ${isUrdu ? "'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', 'Segoe UI', Tahoma, sans-serif" : "'Georgia', 'Times New Roman', serif"};
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 11pt;
      line-height: 1.55;
    }
    .header-box {
      border: 2px solid #084A86;
      border-radius: 8px;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      gap: 14px;
      margin-bottom: 10px;
    }
    .header-box img { width: 62px; height: 62px; object-fit: contain; }
    .header-center { flex: 1; text-align: center; }
    .school-name { font-size: 16pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; }
    .school-addr { font-size: 8.5pt; color: #475569; }
    .exam-title { font-size: 11.5pt; font-weight: 700; color: #084A86; margin-top: 3px; }
    .paper-title { font-size: 11pt; font-weight: 700; margin-top: 2px; }
    .conf-banner {
      background: #991b1b;
      color: #fff;
      text-align: center;
      font-weight: 700;
      font-size: 9.5pt;
      padding: 5px 10px;
      border-radius: 6px;
      margin-bottom: 10px;
      letter-spacing: 0.6px;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px 14px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 12px;
      font-size: 9.5pt;
      margin-bottom: 10px;
    }
    .student-strip {
      border: 1px solid #94a3b8;
      border-radius: 6px;
      padding: 8px 12px;
      display: flex;
      justify-content: space-between;
      font-weight: 700;
      font-size: 9.5pt;
      margin-bottom: 10px;
    }
    .inst-box {
      font-size: 9pt;
      color: #334155;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .inst-box ul { margin: 4px 0 0 18px; padding: 0; }
    .sec-wrap { margin-bottom: 16px; }
    .sec-header {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      padding: 6px 10px;
      font-weight: 800;
      font-size: 10.5pt;
      display: flex;
      justify-content: space-between;
      margin-bottom: 6px;
    }
    .sec-note { font-style: italic; font-size: 9pt; color: #475569; margin-bottom: 8px; }
    .q-block { margin-bottom: 11px; page-break-inside: avoid; }
    .q-row { display: flex; justify-content: space-between; gap: 12px; }
    .q-marks { font-weight: 700; font-size: 9.5pt; color: #334155; white-space: nowrap; }
    .mcq-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 5px 16px;
      margin-top: 5px;
      padding-inline-start: 18px;
      font-size: 10pt;
    }
    .opt-circle {
      display: inline-block;
      width: 20px;
      height: 20px;
      line-height: 18px;
      text-align: center;
      border: 1px solid #475569;
      border-radius: 50%;
      font-size: 8.5pt;
      font-weight: 700;
      margin-inline-end: 5px;
    }
    .tf-row { margin-top: 5px; padding-inline-start: 18px; font-size: 9.5pt; }
    .lines-wrap { margin-top: 6px; padding-inline-start: 18px; }
    .ans-line { border-bottom: 1px dotted #94a3b8; height: 22px; }
    .ans-box {
      margin-top: 5px;
      padding: 7px 10px;
      background: #ecfdf5;
      border-left: 3px solid #059669;
      border-radius: 4px;
      font-size: 9.5pt;
    }
    .guide { color: #334155; margin-top: 3px; }
    .source { color: #64748b; font-size: 8.5pt; font-style: italic; margin-top: 2px; }
  </style>
</head>
<body>
  ${isAnswerKey ? '<div class="conf-banner">CONFIDENTIAL — OFFICIAL TEACHER ANSWER KEY &amp; MARKING GUIDANCE</div>' : ''}
  <div class="header-box">
    <img src="${escapeHtml(logoSrc)}" alt="Logo" onerror="this.style.display='none'" />
    <div class="header-center">
      <div class="school-name">${schoolName}</div>
      <div class="school-addr">${schoolAddress}</div>
      <div class="exam-title">${escapeHtml(paper.examType || 'Examination')} ${paper.academicSession ? `(${escapeHtml(paper.academicSession)})` : ''}</div>
      <div class="paper-title">${escapeHtml(paper.paperTitle)}</div>
    </div>
  </div>

  <div class="meta-grid">
    <div><strong>Class / Program:</strong> ${escapeHtml(paper.className)}${paper.section ? ` (${escapeHtml(paper.section)})` : ''}</div>
    <div><strong>Subject:</strong> ${escapeHtml(paper.subject)}</div>
    <div><strong>Date:</strong> ${escapeHtml(formatExamDate(paper.examDate))}</div>
    <div><strong>Session:</strong> ${escapeHtml(paper.academicSession || 'Current')}</div>
    <div><strong>Duration:</strong> ${escapeHtml(paper.duration || '90 Minutes')}</div>
    <div><strong>Total Marks:</strong> ${escapeHtml(String(paper.totalMarks || 0))}</div>
  </div>

  ${
    !isAnswerKey
      ? `<div class="student-strip">
          <span>Student Name: ______________________________________</span>
          <span>Roll Number: _______________________</span>
        </div>
        <div class="inst-box">
          <strong>General Instructions:</strong>
          <ul>
            ${(paper.generalInstructions || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('')}
          </ul>
        </div>`
      : ''
  }

  ${sectionsHtml}
</body>
</html>`;
}

export function downloadExamPaperPdf({ paper, institution, showAnswerLines = true }) {
  const isUrdu =
    paper.language === 'Urdu' ||
    containsUrduUnicode(paper.paperTitle) ||
    (paper.sections || []).some((s) => (s.questions || []).some((q) => containsUrduUnicode(q.prompt)));

  if (isUrdu && typeof window !== 'undefined') {
    openPrintWindow(
      buildPrintablePaperHtml({ paper, institution, isAnswerKey: false, showAnswerLines })
    );
    return;
  }

  const doc = buildExamPaperPdfDoc({ paper, institution, showAnswerLines });
  const safeName = String(paper.paperTitle || `${paper.subject}-Exam-Paper`)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 70);
  doc.save(`${safeName}.pdf`);
}

export function downloadAnswerKeyPdf({ paper, answerKey, institution }) {
  const isUrdu =
    paper.language === 'Urdu' ||
    containsUrduUnicode(paper.paperTitle) ||
    (answerKey?.entries || []).some((e) => containsUrduUnicode(e.answerText));

  if (isUrdu && typeof window !== 'undefined') {
    openPrintWindow(
      buildPrintablePaperHtml({ paper, answerKey, institution, isAnswerKey: true })
    );
    return;
  }

  const doc = buildAnswerKeyPdfDoc({ paper, answerKey, institution });
  const safeName = String(paper.paperTitle || `${paper.subject}-Exam`)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 65);
  doc.save(`${safeName}_ANSWER_KEY.pdf`);
}

export function openPrintWindow(htmlContent) {
  if (typeof window === 'undefined') return;
  const win = window.open('', '_blank', 'width=920,height=1050');
  if (!win) {
    alert('Please allow pop-ups in your browser to print the examination paper.');
    return;
  }
  win.document.open();
  win.document.write(htmlContent);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 450);
}
