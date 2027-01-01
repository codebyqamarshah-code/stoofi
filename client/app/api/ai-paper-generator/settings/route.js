import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { AIPaperGeneratorSettings } from '@/lib/models';
import {
  authorizeAiPaperRequest,
  getModuleSettings
} from '@/lib/aiPaperAuth';
import { getStorageStatusSummary } from '@/lib/storageAdapter';
import { getGeminiConfig } from '@/lib/geminiPaperGenerator';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { user, error } = await authorizeAiPaperRequest(req);
  if (error) return error;

  try {
    await connectDB();
    const settings = await getModuleSettings();
    const gemini = getGeminiConfig(settings.defaultModel);
    const storage = getStorageStatusSummary();

    return NextResponse.json({
      success: true,
      data: {
        settings,
        canManageSettings: user.role === 'Super Admin' || user.role === 'Admin',
        aiStatus: {
          provider: 'Google Gemini',
          configured: gemini.configured,
          activeModel: gemini.model,
          envVarSet: Boolean(process.env.GEMINI_API_KEY)
        },
        storageStatus: storage
      }
    });
  } catch (err) {
    console.error('GET /api/ai-paper-generator/settings error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to load settings.' },
      { status: 500 }
    );
  }
}

export async function PUT(req) {
  // Strictly Super Admin & Admin ONLY — returns 403 for Teacher and all other roles
  const { user, error } = await authorizeAiPaperRequest(req, { adminOnly: true });
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json();
    const updates = {};

    if (body.defaultModel !== undefined) {
      updates.defaultModel = String(body.defaultModel || 'gemini-3.5-flash-lite').trim();
    }
    if (body.defaultDuration !== undefined) {
      updates.defaultDuration = String(body.defaultDuration || '90 Minutes').trim();
    }
    if (body.defaultDifficulty && ['Easy', 'Medium', 'Hard', 'Mixed'].includes(body.defaultDifficulty)) {
      updates.defaultDifficulty = body.defaultDifficulty;
    }
    if (body.defaultLanguage && ['English', 'Urdu'].includes(body.defaultLanguage)) {
      updates.defaultLanguage = body.defaultLanguage;
    }
    if (Array.isArray(body.defaultInstructions)) {
      updates.defaultInstructions = body.defaultInstructions
        .map((s) => String(s || '').trim())
        .filter(Boolean);
    }
    if (body.enforceTeacherSubjectAssignment !== undefined) {
      updates.enforceTeacherSubjectAssignment = Boolean(body.enforceTeacherSubjectAssignment);
    }
    if (body.allowTeacherTextbookUpload !== undefined) {
      updates.allowTeacherTextbookUpload = Boolean(body.allowTeacherTextbookUpload);
    }
    if (body.allowTeacherDeleteOwnPapers !== undefined) {
      updates.allowTeacherDeleteOwnPapers = Boolean(body.allowTeacherDeleteOwnPapers);
    }
    if (body.maxPdfSizeMb !== undefined) {
      const mb = Number(body.maxPdfSizeMb);
      if (Number.isFinite(mb) && mb >= 1 && mb <= 100) {
        updates.maxPdfSizeMb = mb;
      }
    }
    if (body.maxChapterCharsForAi !== undefined) {
      const chars = Number(body.maxChapterCharsForAi);
      if (Number.isFinite(chars) && chars >= 4000 && chars <= 150000) {
        updates.maxChapterCharsForAi = chars;
      }
    }
    if (body.headerSubtitle !== undefined) {
      updates.headerSubtitle = String(body.headerSubtitle || '').trim();
    }
    if (body.showAnswerLinesInPdf !== undefined) {
      updates.showAnswerLinesInPdf = Boolean(body.showAnswerLinesInPdf);
    }
    if (body.showSourceCitationsInEditor !== undefined) {
      updates.showSourceCitationsInEditor = Boolean(body.showSourceCitationsInEditor);
    }

    updates.updatedBy = user._id;

    const updated = await AIPaperGeneratorSettings.findOneAndUpdate(
      { key: 'default' },
      { $set: updates },
      { new: true, upsert: true }
    );

    return NextResponse.json({
      success: true,
      message: 'AI Paper Generator settings updated successfully.',
      data: updated
    });
  } catch (err) {
    console.error('PUT /api/ai-paper-generator/settings error:', err);
    return NextResponse.json(
      { success: false, message: err.message || 'Failed to save settings.' },
      { status: 500 }
    );
  }
}
