const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// Load client/.env.local into process.env for test execution
const envLocalPath = path.resolve(__dirname, '../.env.local');
if (fs.existsSync(envLocalPath)) {
  const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

function toFileUrl(relPath) {
  return 'file://' + path.resolve(__dirname, relPath).replace(/\\/g, '/');
}

describe('AI Paper Generator — Complete End-to-End Verification Suite', async () => {
  const routeProtection = await import(toFileUrl('../lib/routeProtection.js'));
  const sidebarConfig = await import(toFileUrl('../lib/sidebarConfig.js'));
  const searchConfig = await import(toFileUrl('../lib/searchConfig.js'));
  const jwtSecret = await import(toFileUrl('../lib/jwt-secret.js'));
  const edgeRbac = await import(toFileUrl('../lib/edgeRbac.js'));
  const storageAdapter = await import(toFileUrl('../lib/storageAdapter.js'));
  const pdfExtractor = await import(toFileUrl('../lib/pdfChapterExtractor.js'));
  const geminiGen = await import(toFileUrl('../lib/geminiPaperGenerator.js'));
  const examPaperPdf = await import(toFileUrl('../lib/examPaperPdf.js'));
  const dbMod = await import(toFileUrl('../lib/db.js'));
  const models = await import(toFileUrl('../lib/models.js'));
  const { jsPDF } = require('../node_modules/jspdf');

  const cleanupIds = {
    bookId: null,
    textbookId: null,
    storedFile: null,
    paperId: null
  };

  let samplePdfBuffer = null;
  let extractedChapters = [];

  before(async () => {
    await dbMod.connectDB();

    // Build a realistic 3-chapter Physics Class 11 textbook PDF using jsPDF
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Chapter 1: Measurements', 14, 22);
    doc.setFontSize(11);
    doc.text(
      '1.1 Physical Quantities\nAll measurable quantities are called physical quantities, divided into base quantities and derived quantities.\nThe seven SI base units are meter (m) for length, kilogram (kg) for mass, second (s) for time, ampere (A) for electric current, kelvin (K) for thermodynamic temperature, mole (mol) for amount of substance, and candela (cd) for luminous intensity.\nPrecision refers to how close repeated measurements are to each other, whereas accuracy refers to how close a measurement is to the true standard value.',
      14,
      35,
      { maxWidth: 180 }
    );

    doc.addPage();
    doc.setFontSize(16);
    doc.text('Chapter 2: Vectors and Equilibrium', 14, 22);
    doc.setFontSize(11);
    doc.text(
      '2.1 Rectangular Coordinate System and Vectors\nA scalar quantity is completely described by magnitude and unit alone (such as mass, speed, energy). A vector quantity requires magnitude, unit, and direction (such as displacement, velocity, force, torque).\nThe dot product (scalar product) of two vectors A and B is A.B = AB cos(theta). The cross product (vector product) has magnitude AB sin(theta) directed perpendicular to the plane by the right-hand rule.\nFirst condition of equilibrium states that the vector sum of all external forces acting on a body is zero (Sigma F = 0).',
      14,
      35,
      { maxWidth: 180 }
    );

    doc.addPage();
    doc.setFontSize(16);
    doc.text('Chapter 3: Motion and Force', 14, 22);
    doc.setFontSize(11);
    doc.text(
      '3.1 Laws of Motion and Momentum\nLinear momentum p of an object of mass m moving with velocity v is defined as p = mv, measured in kg m/s or N s.\nImpulse is the product of average force and time interval (J = F * delta t), which equals the change in linear momentum.\nIn an isolated system with no external net force, the total linear momentum remains conserved before and after an elastic or inelastic collision.',
      14,
      35,
      { maxWidth: 180 }
    );

    samplePdfBuffer = Buffer.from(doc.output('arraybuffer'));
  });

  after(async () => {
    try {
      if (cleanupIds.storedFile) {
        await storageAdapter.removeTextbookPdf(cleanupIds.storedFile).catch(() => null);
      }
      if (cleanupIds.textbookId) {
        await models.TextbookChapter.deleteMany({ textbookId: cleanupIds.textbookId }).catch(() => null);
        await models.DigitalTextbook.findByIdAndDelete(cleanupIds.textbookId).catch(() => null);
      }
      if (cleanupIds.bookId) {
        await models.Book.findByIdAndDelete(cleanupIds.bookId).catch(() => null);
      }
      if (cleanupIds.paperId) {
        await models.AIPaperAnswerKey.deleteOne({ paperId: cleanupIds.paperId }).catch(() => null);
        await models.AIPaperHistory.deleteMany({ paperId: cleanupIds.paperId }).catch(() => null);
        await models.AIPaper.findByIdAndDelete(cleanupIds.paperId).catch(() => null);
      }
    } finally {
      const mongoose = require('../node_modules/mongoose');
      await mongoose.disconnect().catch(() => null);
    }
  });

  it('1. Strict RBAC: Super Admin, Admin, and Teacher CAN access module (Settings restricted to Admin/Super Admin)', () => {
    for (const role of ['Super Admin', 'Admin']) {
      assert.strictEqual(routeProtection.isRouteAllowed(role, '/dashboard/ai-paper-generator'), true);
      assert.strictEqual(routeProtection.isRouteAllowed(role, '/dashboard/ai-paper-generator/generate'), true);
      assert.strictEqual(routeProtection.isRouteAllowed(role, '/dashboard/ai-paper-generator/settings'), true);

      const sidebar = sidebarConfig.getStoredSidebar(role);
      const allItems = sidebar.flatMap((g) => g.items || []);
      const aiItem = allItems.find((it) => it.name === 'AI Paper Generator');
      assert.ok(aiItem, `${role} sidebar must include AI Paper Generator`);

      // Must NOT be placed inside Library Management
      const libItem = allItems.find((it) => it.name === 'Library');
      const inLibrary = (libItem?.subItems || []).some((s) =>
        String(s.href || '').includes('ai-paper-generator')
      );
      assert.strictEqual(inLibrary, false, 'AI Paper Generator must NOT be placed inside Library');
    }

    // Teacher access: allowed for module, blocked for /settings
    assert.strictEqual(routeProtection.isRouteAllowed('Teacher', '/dashboard/ai-paper-generator'), true);
    assert.strictEqual(routeProtection.isRouteAllowed('Teacher', '/dashboard/ai-paper-generator/generate'), true);
    assert.strictEqual(routeProtection.isRouteAllowed('Teacher', '/dashboard/ai-paper-generator/books'), true);
    assert.strictEqual(routeProtection.isRouteAllowed('Teacher', '/dashboard/ai-paper-generator/settings'), false);

    const teacherSidebar = sidebarConfig.getStoredSidebar('Teacher');
    const teacherAiItem = teacherSidebar
      .flatMap((g) => g.items || [])
      .find((it) => it.name === 'AI Paper Generator');
    assert.ok(teacherAiItem, 'Teacher sidebar must include AI Paper Generator');
    assert.strictEqual(
      (teacherAiItem.subItems || []).some((s) => s.href === '/dashboard/ai-paper-generator/settings'),
      false,
      'Teacher sidebar must not show Admin Settings'
    );
  });

  it('2. Strict RBAC: Student, Librarian, and Accountant CANNOT see or access AI Paper Generator anywhere', async () => {
    const forbiddenRoles = ['Student', 'Librarian', 'Accountant', 'Parent', 'Cashier', 'Finance Manager', 'Staff'];

    for (const role of forbiddenRoles) {
      assert.strictEqual(
        routeProtection.isRouteAllowed(role, '/dashboard/ai-paper-generator'),
        false,
        `${role} must be blocked from /dashboard/ai-paper-generator`
      );
      assert.strictEqual(
        routeProtection.isRouteAllowed(role, '/dashboard/ai-paper-generator/generate'),
        false
      );
      assert.strictEqual(
        routeProtection.isRouteAllowed(role, '/dashboard/ai-paper-generator/books'),
        false
      );

      // Must NOT appear in sidebar
      const menu = sidebarConfig.getStoredSidebar(role);
      const hasAiLink = menu.some((g) =>
        (g.items || []).some(
          (it) =>
            it.name === 'AI Paper Generator' ||
            String(it.href || '').includes('ai-paper-generator') ||
            (it.subItems || []).some((s) => String(s.href || '').includes('ai-paper-generator'))
        )
      );
      assert.strictEqual(hasAiLink, false, `${role} sidebar must NEVER contain AI Paper Generator`);

      // Must NOT appear in global search bar results
      const searchHits = searchConfig.searchRoutes('AI Paper Generator', role, 10);
      const leakedHit = searchHits.some((h) => String(h.route || '').includes('ai-paper-generator'));
      assert.strictEqual(leakedHit, false, `${role} global search must NEVER surface AI Paper Generator`);

      // Edge Middleware RBAC evaluator must return HTTP 403 when token belongs to forbidden role
      const token = jwtSecret.signToken({ id: '507f1f77bcf86cd799439011', role }, { expiresIn: '1h' });
      const edgeDecision = await edgeRbac.evaluateEdgeAiPaperAccess({
        pathname: '/dashboard/ai-paper-generator',
        token
      });
      assert.strictEqual(edgeDecision.allowed, false);
      assert.strictEqual(edgeDecision.statusCode, 403, `Edge middleware must return HTTP 403 for ${role}`);
    }
  });

  it('3. PDF Upload Validation & Cloudflare R2 SigV4 + MongoDB GridFS Persistent Storage work reliably', async () => {
    // Reject non-PDF extension
    const badExt = pdfExtractor.validatePdfUpload({
      buffer: Buffer.from('%PDF-1.4 sample'),
      fileName: 'malware.exe',
      mimeType: 'application/pdf'
    });
    assert.strictEqual(badExt.valid, false);

    // Reject spoofed file missing %PDF- binary magic header
    const badMagic = pdfExtractor.validatePdfUpload({
      buffer: Buffer.from('not a real pdf binary'),
      fileName: 'fake.pdf',
      mimeType: 'application/pdf'
    });
    assert.strictEqual(badMagic.valid, false);

    // Accept genuine PDF buffer
    const validRes = pdfExtractor.validatePdfUpload({
      buffer: samplePdfBuffer,
      fileName: 'physics_11.pdf',
      mimeType: 'application/pdf'
    });
    assert.strictEqual(validRes.valid, true);

    // Verify Cloudflare R2 AWS SigV4 signing format
    const signed = storageAdapter.buildSignedS3Request({
      method: 'PUT',
      endpoint: 'https://demoaccount.r2.cloudflarestorage.com',
      bucketName: 'stoofi-textbooks',
      key: 'textbooks/physics_11.pdf',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      body: samplePdfBuffer,
      contentType: 'application/pdf'
    });
    assert.ok(signed.url.includes('r2.cloudflarestorage.com/stoofi-textbooks/textbooks/physics_11.pdf'));
    assert.ok(signed.headers.Authorization.startsWith('AWS4-HMAC-SHA256 Credential='));

    // Store & retrieve binary PDF via persistent MongoDB GridFS storage (not Base64 in document)
    const stored = await storageAdapter.storeTextbookPdf({
      buffer: samplePdfBuffer,
      fileName: 'physics_11_test.pdf',
      metadata: { testSuite: true }
    });
    cleanupIds.storedFile = stored;
    assert.ok(stored.storageKey.endsWith('.pdf'));

    const retrieved = await storageAdapter.retrieveTextbookPdf(stored);
    assert.strictEqual(retrieved.length, samplePdfBuffer.length);
    assert.strictEqual(
      storageAdapter.computeBufferSha256(retrieved),
      storageAdapter.computeBufferSha256(samplePdfBuffer)
    );
  });

  it('4. PDF Text Extraction, Scanned PDF Guard, Chapter Detection, Manual Editing & Multi-Chapter Isolation work', async () => {
    const extraction = await pdfExtractor.extractPagesFromPdfBuffer(samplePdfBuffer);
    assert.strictEqual(extraction.totalPages, 3);
    assert.strictEqual(extraction.isScannedOrEmpty, false);

    // Blank / image-only PDF must NOT pretend text extraction succeeded
    const blankDoc = new jsPDF();
    blankDoc.rect(10, 10, 100, 100);
    const blankBuf = Buffer.from(blankDoc.output('arraybuffer'));
    const blankRes = await pdfExtractor.extractPagesFromPdfBuffer(blankBuf);
    assert.strictEqual(blankRes.isScannedOrEmpty, true, 'Scanned/blank PDF must be flagged');

    // Automatic chapter detection
    extractedChapters = pdfExtractor.detectChaptersFromPages(extraction.pages);
    assert.strictEqual(extractedChapters.length, 3);
    assert.strictEqual(extractedChapters[0].chapterNumber, 1);
    assert.ok(extractedChapters[0].title.includes('Measurements'));
    assert.strictEqual(extractedChapters[0].startPage, 1);
    assert.strictEqual(extractedChapters[0].endPage, 1);
    assert.ok(extractedChapters[1].title.includes('Vectors'));
    assert.ok(extractedChapters[2].title.includes('Motion'));

    // Manual chapter title & boundary correction
    const manualChapters = pdfExtractor.buildChaptersFromPageBoundaries(
      extraction.pages,
      [
        { chapterNumber: 1, title: 'Measurements & SI Units (Edited)', startPage: 1, endPage: 1 },
        { chapterNumber: 2, title: 'Vectors & Dynamics Combined', startPage: 2, endPage: 3 }
      ],
      true
    );
    assert.strictEqual(manualChapters.length, 2);
    assert.strictEqual(manualChapters[0].isManuallyEdited, true);
    assert.ok(manualChapters[1].fullText.includes('Page 2') && manualChapters[1].fullText.includes('Page 3'));

    // Multi-chapter selection isolation: selecting ONLY Ch 1 & Ch 3 must exclude Ch 2 content
    const ch1And3Context = geminiGen.buildSelectedChaptersContext([
      extractedChapters[0],
      extractedChapters[2]
    ]);
    assert.ok(ch1And3Context.contextText.includes('Measurements'));
    assert.ok(ch1And3Context.contextText.includes('Momentum'));
    assert.strictEqual(
      ch1And3Context.contextText.includes('Rectangular Coordinate System'),
      false,
      'Unselected Chapter 2 content must NOT be sent to AI'
    );
  });

  it('5. Marks Distribution Validator & Missing API Key Error Handling work strictly', async () => {
    // Mismatched total marks (28 vs 30) must be rejected
    const badDist = geminiGen.validateMarksDistribution(
      [
        { questionType: 'MCQ', count: 8, marksPerQuestion: 1 },
        { questionType: 'SHORT', count: 5, marksPerQuestion: 2 },
        { questionType: 'LONG', count: 2, marksPerQuestion: 5 }
      ],
      30
    );
    assert.strictEqual(badDist.valid, false);

    // Exact 30 marks distribution must pass
    const exactDist = geminiGen.validateMarksDistribution(
      [
        { questionType: 'MCQ', count: 10, marksPerQuestion: 1 },
        { questionType: 'SHORT', count: 5, marksPerQuestion: 2 },
        { questionType: 'LONG', count: 2, marksPerQuestion: 5 }
      ],
      30
    );
    assert.strictEqual(exactDist.valid, true);
    assert.strictEqual(exactDist.calculatedTotal, 30);

    // Missing GEMINI_API_KEY must raise AiConfigurationError clearly
    const savedKey = process.env.GEMINI_API_KEY;
    try {
      process.env.GEMINI_API_KEY = '';
      await assert.rejects(
        () =>
          geminiGen.generateFullExamPaper({
            paperTitle: 'Test Missing Key',
            subject: 'Physics',
            className: 'Class 11',
            totalMarks: 5,
            distribution: [{ questionType: 'MCQ', count: 5, marksPerQuestion: 1 }],
            chapters: extractedChapters
          }),
        (err) => err.isConfigError === true && err.statusCode === 503
      );
    } finally {
      process.env.GEMINI_API_KEY = savedKey;
    }
  });

  it('6. Live Gemini Generation, MongoDB Persistence, Editing, Exam PDF & Separate Answer Key PDF work end-to-end', async () => {
    assert.ok(process.env.GEMINI_API_KEY, 'GEMINI_API_KEY must be configured in .env.local');

    // 1. Link Library Book + DigitalTextbook + TextbookChapters in MongoDB
    const dummyUserId = '507f1f77bcf86cd799439011';
    const libBook = await models.Book.create({
      title: 'Test Physics Class 11 (Automated Verification)',
      subject: 'Physics',
      className: 'Class 11',
      author: 'PCTB',
      publisher: 'Punjab Textbook Board',
      bookNo: `TST-${Date.now().toString().slice(-5)}`,
      quantity: 3
    });
    cleanupIds.bookId = libBook._id;

    const tbDoc = await models.DigitalTextbook.create({
      bookId: libBook._id,
      title: libBook.title,
      subject: 'Physics',
      className: 'Class 11',
      fileName: 'physics_11.pdf',
      fileSizeBytes: samplePdfBuffer.length,
      fileSha256: storageAdapter.computeBufferSha256(samplePdfBuffer),
      storageProvider: cleanupIds.storedFile.storageProvider,
      storageKey: cleanupIds.storedFile.storageKey,
      storageBucket: cleanupIds.storedFile.storageBucket,
      gridFsFileId: cleanupIds.storedFile.gridFsFileId,
      processingStatus: 'Completed',
      totalPages: 3,
      totalCharacters: 1200,
      chaptersCount: extractedChapters.length,
      uploadedBy: dummyUserId,
      uploadedByName: 'Automated Test Runner',
      uploadedByRole: 'Super Admin'
    });
    cleanupIds.textbookId = tbDoc._id;

    const savedChapters = await models.TextbookChapter.insertMany(
      extractedChapters.map((c) => ({
        ...c,
        textbookId: tbDoc._id,
        bookId: libBook._id
      }))
    );
    assert.strictEqual(savedChapters.length, 3);

    // 2. Live Gemini AI Paper Generation from Selected Chapters 1 & 3 (12 Marks: 4 MCQ×1 + 2 Short×2 + 1 Long×4)
    const generated = await geminiGen.generateFullExamPaper({
      paperTitle: 'Physics Class 11 — Chapters 1 & 3 Assessment',
      subject: 'Physics',
      className: 'Class 11',
      examType: 'Monthly Test',
      totalMarks: 12,
      difficulty: 'Medium',
      language: 'English',
      distribution: [
        { questionType: 'MCQ', label: 'MCQs', count: 4, marksPerQuestion: 1, sectionTitle: 'Section A — MCQs' },
        { questionType: 'SHORT', label: 'Short Questions', count: 2, marksPerQuestion: 2, sectionTitle: 'Section B — Short Questions' },
        { questionType: 'LONG', label: 'Long Questions', count: 1, marksPerQuestion: 4, sectionTitle: 'Section C — Long Question' }
      ],
      chapters: [savedChapters[0].toObject(), savedChapters[2].toObject()]
    });

    assert.strictEqual(generated.totalMarks, 12, 'Generated total marks must equal 12');
    assert.strictEqual(generated.questionsCount, 7, 'Must generate exact 7 questions (4+2+1)');
    assert.strictEqual(generated.sections[0].questions.length, 4);
    assert.strictEqual(generated.sections[0].questions[0].options.length, 4);
    assert.strictEqual(generated.answerKeyEntries.length, 7);

    // Verify zero answer leakage inside student paper questions
    for (const sec of generated.sections) {
      for (const q of sec.questions) {
        assert.strictEqual(q.correctOption, undefined, 'Student paper question must not carry correctOption');
        assert.strictEqual(q.answerText, undefined, 'Student paper question must not carry answerText');
      }
    }

    // 3. Persist Draft Paper + Separate Answer Key in MongoDB & verify reload persistence
    const savedPaper = await models.AIPaper.create({
      paperTitle: 'Physics Class 11 — Chapters 1 & 3 Assessment',
      academicSession: '2026-2027',
      className: 'Class 11',
      subject: 'Physics',
      examType: 'Monthly Test',
      duration: '45 Minutes',
      totalMarks: generated.totalMarks,
      difficulty: 'Medium',
      language: 'English',
      textbookId: tbDoc._id,
      textbookTitle: tbDoc.title,
      sections: generated.sections,
      distribution: generated.normalizedDistribution,
      status: 'Draft',
      aiModel: generated.modelUsed,
      createdBy: dummyUserId,
      createdByName: 'Automated Test Runner',
      createdByRole: 'Super Admin'
    });
    cleanupIds.paperId = savedPaper._id;

    await models.AIPaperAnswerKey.create({
      paperId: savedPaper._id,
      paperTitle: savedPaper.paperTitle,
      subject: 'Physics',
      className: 'Class 11',
      totalMarks: savedPaper.totalMarks,
      entries: generated.answerKeyEntries,
      createdBy: dummyUserId
    });

    // Simulate Paper Edit + Teacher Approval + Reload from MongoDB
    savedPaper.sections[0].questions[0].prompt = 'Edited Question: Which of the following is an SI base unit?';
    savedPaper.status = 'Approved';
    await savedPaper.save();

    const reloadedPaper = await models.AIPaper.findById(savedPaper._id).lean();
    const reloadedKey = await models.AIPaperAnswerKey.findOne({ paperId: savedPaper._id }).lean();
    assert.ok(reloadedPaper && reloadedKey, 'Saved paper and separate answer key must persist across reload');
    assert.strictEqual(reloadedPaper.status, 'Approved');
    assert.ok(reloadedPaper.sections[0].questions[0].prompt.startsWith('Edited Question:'));

    // 4. Generate Student Exam Paper PDF and Separate Answer Key PDF and verify strict separation
    const studentPdfDoc = examPaperPdf.buildExamPaperPdfDoc({
      paper: reloadedPaper,
      institution: { schoolName: 'Pak Royal College Sharaqpur' }
    });
    const studentPdfRaw = Buffer.from(studentPdfDoc.output('arraybuffer')).toString('latin1');
    assert.ok(studentPdfRaw.startsWith('%PDF-'), 'Student Exam Paper must be a valid PDF');
    assert.strictEqual(
      studentPdfRaw.includes('OFFICIAL ANSWER KEY'),
      false,
      'Student Exam Paper PDF must NEVER include the Answer Key'
    );

    const keyPdfDoc = examPaperPdf.buildAnswerKeyPdfDoc({
      paper: reloadedPaper,
      answerKey: reloadedKey,
      institution: { schoolName: 'Pak Royal College Sharaqpur' }
    });
    const keyPdfRaw = Buffer.from(keyPdfDoc.output('arraybuffer')).toString('latin1');
    assert.ok(keyPdfRaw.startsWith('%PDF-'), 'Separate Answer Key must be a valid PDF');
    assert.ok(keyPdfRaw.includes('OFFICIAL ANSWER KEY'), 'Answer Key PDF must include Answer Key header');
  });

  it('8. Gemini Fallback Model Hygiene & Error Handling (401/403, 503 fallback, 429 rate-limit, AbortController timeout)', async () => {
    // Only fast documented Flash-Lite models should be in fallback list
    assert.deepStrictEqual(geminiGen.SUPPORTED_FAST_FALLBACK_MODELS, [
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-flash-lite-latest'
    ]);

    const origFetch = global.fetch;
    const origKey = process.env.GEMINI_API_KEY;
    const secretSentinel = 'AIzaSyFakeSecretSentinelForUnitTest999';
    process.env.GEMINI_API_KEY = secretSentinel;

    try {
      // 8a. 401/403 Authentication error must throw AiConfigurationError immediately without leaking key
      global.fetch = async () => ({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
        text: async () => JSON.stringify({ error: { message: `API key ${secretSentinel} is invalid.` } })
      });
      await assert.rejects(
        () =>
          geminiGen.callGeminiJson({
            systemInstruction: 'sys',
            userPrompt: 'usr',
            modelOverride: 'gemini-3.5-flash-lite'
          }),
        (err) => {
          assert.strictEqual(err.isConfigError, true);
          assert.strictEqual(err.statusCode, 503);
          assert.strictEqual(err.message.includes(secretSentinel), false, 'API key must NEVER leak in error message');
          return true;
        }
      );

      // 8b. 503 transient failure on primary model retries and falls back cleanly to gemini-3.1-flash-lite
      const calledUrls = [];
      global.fetch = async (url) => {
        calledUrls.push(url);
        if (url.includes('gemini-3.5-flash-lite')) {
          return {
            ok: false,
            status: 503,
            statusText: 'Service Unavailable',
            headers: new Headers(),
            text: async () => JSON.stringify({ error: { message: 'Model overloaded' } })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: '{"ok":true,"source":"fallback"}' }] } }]
          })
        };
      };
      const fallbackRes = await geminiGen.callGeminiJson({
        systemInstruction: 'sys',
        userPrompt: 'usr',
        modelOverride: 'gemini-3.5-flash-lite'
      });
      assert.strictEqual(fallbackRes.modelUsed, 'gemini-3.1-flash-lite');
      assert.strictEqual(fallbackRes.parsed.source, 'fallback');
      assert.strictEqual(calledUrls.filter((u) => u.includes('gemini-3.5-flash-lite')).length, 2);

      // 8c. Exhausted 429 rate limits preserve HTTP 429 statusCode and guidance
      global.fetch = async () => ({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        headers: new Headers({ 'retry-after': '1' }),
        text: async () => JSON.stringify({ error: { message: 'Resource has been exhausted.' } })
      });
      await assert.rejects(
        () =>
          geminiGen.callGeminiJson({
            systemInstruction: 'sys',
            userPrompt: 'usr',
            modelOverride: 'gemini-3.5-flash-lite'
          }),
        (err) => {
          assert.strictEqual(err.statusCode, 429);
          assert.ok(err.message.includes('rate limit exceeded'));
          return true;
        }
      );

      // 8d. Hung requests trigger AbortController timeout and surface HTTP 504
      global.fetch = (_url, opts) =>
        new Promise((_, reject) => {
          opts.signal.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        });
      await assert.rejects(
        () =>
          geminiGen.callGeminiJson({
            systemInstruction: 'sys',
            userPrompt: 'usr',
            modelOverride: 'gemini-3.5-flash-lite',
            timeoutMs: 25
          }),
        (err) => {
          assert.strictEqual(err.statusCode, 504);
          assert.ok(err.message.includes('timed out'));
          return true;
        }
      );

      // 8e. Trailing comma JSON repair and automatic retry on malformed JSON
      let malformedTries = 0;
      global.fetch = async () => {
        malformedTries++;
        if (malformedTries === 1) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              candidates: [{ content: { parts: [{ text: '{"broken": ' }] } }]
            })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: '{"ok": true, "items": [1, 2,],}' }] } }]
          })
        };
      };
      const repaired = await geminiGen.callGeminiJson({
        systemInstruction: 'sys',
        userPrompt: 'usr',
        modelOverride: 'gemini-3.5-flash-lite'
      });
      assert.strictEqual(malformedTries, 2);
      assert.strictEqual(repaired.parsed.ok, true);
      assert.deepStrictEqual(repaired.parsed.items, [1, 2]);
    } finally {
      global.fetch = origFetch;
      if (origKey !== undefined) {
        process.env.GEMINI_API_KEY = origKey;
      } else {
        delete process.env.GEMINI_API_KEY;
      }
    }
  });

  it('9. Live Server-Side Gemini JSON Question Generation responds cleanly with gemini-3.5-flash-lite', async (t) => {
    if (!String(process.env.GEMINI_API_KEY || '').trim()) {
      t.skip('GEMINI_API_KEY not configured in environment');
      return;
    }

    const res = await geminiGen.callGeminiJson({
      systemInstruction:
        'You are a physics exam setter. Generate strictly valid JSON grounded ONLY in the supplied excerpt. Always wrap output in a JSON object with a top-level "questions" array.',
      userPrompt:
        'Return a JSON object with a top-level "questions" array containing EXACTLY 2 items: first item type "MCQ" with 4 options, second item type "SHORT" with answerText. Schema: {"questions":[{"type":"MCQ","prompt":"...","options":["A","B","C","D"],"correct":"A"},{"type":"SHORT","prompt":"...","answerText":"..."}]}. Excerpt: "The seven SI base units include meter (m) for length, kilogram (kg) for mass, and second (s) for time."',
      modelOverride: 'gemini-3.5-flash-lite',
      timeoutMs: 25000
    });

    const questionsList = Array.isArray(res.parsed?.questions)
      ? res.parsed.questions
      : Array.isArray(res.parsed)
        ? res.parsed
        : null;
    assert.ok(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest'].includes(res.modelUsed));
    assert.ok(
      Array.isArray(questionsList),
      `Live Gemini response must contain questions array (got: ${JSON.stringify(res.parsed).slice(0, 220)})`
    );
    assert.strictEqual(questionsList.length, 2, 'Live Gemini must return exact requested 2 questions');
  });

  it('10. GridFS Bucket Integrity, Oversize Rejection, Cleanup Zero-Orphan Check & Complete Role Access Matrix', async () => {
    // Reject oversize PDF exceeding max size limit cleanly
    const maxBytes = storageAdapter.getMaxPdfSizeBytes();
    assert.ok(maxBytes >= 1024 * 1024);
    const oversizedCheck = pdfExtractor.validatePdfUpload({
      buffer: Buffer.concat([Buffer.from('%PDF-1.4 '), Buffer.alloc(1024)]),
      fileName: 'oversize_check.pdf',
      mimeType: 'application/pdf',
      maxBytes: 512
    });
    assert.strictEqual(oversizedCheck.valid, false, 'validatePdfUpload must reject PDFs larger than maxBytes');

    // Clean any previous aborted QA probe files in GridFS, then test store/retrieve/delete zero-orphan parity
    await dbMod.connectDB();
    const mongooseMod = require('../node_modules/mongoose');
    const mongoDb = mongooseMod.connection.db;
    const staleFiles = await mongoDb
      .collection('digital_textbooks.files')
      .find({ 'metadata.qaProbe': true })
      .toArray();
    for (const sf of staleFiles) {
      await storageAdapter.removeTextbookPdf({
        storageProvider: 'mongodb-gridfs',
        gridFsFileId: String(sf._id)
      });
    }

    const gridDoc = await storageAdapter.storeTextbookPdf({
      buffer: samplePdfBuffer,
      fileName: 'gridfs_qa_cleanup_probe.pdf',
      metadata: { qaProbe: true }
    });
    try {
      const oid = new mongooseMod.Types.ObjectId(gridDoc.gridFsFileId);

      const filesBefore = await mongoDb.collection('digital_textbooks.files').countDocuments({ _id: oid });
      const chunksBefore = await mongoDb.collection('digital_textbooks.chunks').countDocuments({ files_id: oid });
      assert.strictEqual(filesBefore, 1, 'GridFS .files must contain uploaded PDF');
      assert.ok(chunksBefore >= 1, 'GridFS .chunks must contain at least 1 binary chunk');

      const dl = await storageAdapter.retrieveTextbookPdf(gridDoc);
      assert.strictEqual(storageAdapter.computeBufferSha256(dl), storageAdapter.computeBufferSha256(samplePdfBuffer));

      await storageAdapter.removeTextbookPdf(gridDoc);
      const filesAfter = await mongoDb.collection('digital_textbooks.files').countDocuments({ _id: oid });
      const chunksAfter = await mongoDb.collection('digital_textbooks.chunks').countDocuments({ files_id: oid });
      assert.strictEqual(filesAfter, 0, 'GridFS .files must have 0 records after deletion');
      assert.strictEqual(chunksAfter, 0, 'GridFS .chunks must have 0 chunks after deletion');
    } finally {
      await storageAdapter.removeTextbookPdf(gridDoc).catch(() => null);
    }

    // Verify Teacher is allowed main module routes but returns 403 on /dashboard/ai-paper-generator/settings
    const teacherToken = jwtSecret.signToken({ id: '507f1f77bcf86cd799439022', role: 'Teacher' }, { expiresIn: '1h' });
    const teacherGen = await edgeRbac.evaluateEdgeAiPaperAccess({ pathname: '/dashboard/ai-paper-generator/generate', token: teacherToken });
    const teacherSettings = await edgeRbac.evaluateEdgeAiPaperAccess({ pathname: '/dashboard/ai-paper-generator/settings', token: teacherToken });
    assert.strictEqual(teacherGen.allowed, true);
    assert.strictEqual(teacherSettings.allowed, false);
    assert.strictEqual(teacherSettings.statusCode, 403);

    // Admin has full module + settings access
    const adminToken = jwtSecret.signToken({ id: '507f1f77bcf86cd799439033', role: 'Admin' }, { expiresIn: '1h' });
    const adminSettings = await edgeRbac.evaluateEdgeAiPaperAccess({ pathname: '/dashboard/ai-paper-generator/settings', token: adminToken });
    assert.strictEqual(adminSettings.allowed, true);

    // Verify Admin appears in routeProtection, sidebar & search while Librarian does not
    assert.strictEqual(routeProtection.isRouteAllowed('Admin', '/dashboard/ai-paper-generator/settings'), true);
    assert.strictEqual(routeProtection.isRouteAllowed('Librarian', '/dashboard/ai-paper-generator'), false);
    assert.strictEqual(routeProtection.isRouteAllowed('Library', '/dashboard/ai-paper-generator'), false);
  });
});
