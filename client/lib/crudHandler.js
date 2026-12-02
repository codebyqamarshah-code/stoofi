import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { authenticateRequest } from '@/lib/authGuard';
import { parseRequestBody } from '@/lib/parseRequestBody';

/**
 * Resolves standard GET & POST App Router handlers for a Mongoose model.
 * All requests require authentication via authenticateRequest.
 */
export function createCollectionHandlers(Model, options = {}) {
  const {
    sort = { createdAt: -1 },
    buildFilter = null,
    beforeCreate = null,
    limitDefault = 200,
    allowedRoles = null,
  } = options;

  async function GET(req) {
    try {
      const auth = await authenticateRequest(req, allowedRoles ? { allowedRoles } : {});
      if (auth.error) return auth.error;

      await connectDB();
      const { searchParams } = new URL(req.url);
      const filter = buildFilter ? await buildFilter(searchParams, auth.user) : {};
      const limitParam = parseInt(searchParams.get('limit') || '', 10);
      const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 1000) : limitDefault;

      const items = await Model.find(filter).sort(sort).limit(limit).lean();
      return NextResponse.json({ success: true, count: items.length, data: items });
    } catch (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
  }

  async function POST(req) {
    try {
      const auth = await authenticateRequest(req, allowedRoles ? { allowedRoles } : {});
      if (auth.error) return auth.error;

      await connectDB();
      let payload = await parseRequestBody(req);
      if (beforeCreate) {
        const result = await beforeCreate(payload, auth.user);
        if (result instanceof NextResponse) return result;
        payload = result || payload;
      }

      const created = await Model.create(payload);
      return NextResponse.json({ success: true, data: created }, { status: 201 });
    } catch (error) {
      const status = error.status || (error.name === 'ValidationError' || error.code === 11000 ? 400 : 500);
      return NextResponse.json({ success: false, message: error.message }, { status });
    }
  }

  return { GET, POST };
}

/**
 * Resolves GET, PUT, PATCH, and DELETE handlers for a single item `[id]` route.
 * Validates ObjectId format and enforces `canDelete` on DELETE requests.
 */
export function createItemHandlers(Model, options = {}) {
  const { beforeUpdate = null, afterDelete = null, allowedRoles = null } = options;

  async function resolveId(paramsPromise) {
    const { id } = await paramsPromise;
    return String(id || '').trim();
  }

  async function GET(req, { params }) {
    try {
      const auth = await authenticateRequest(req, allowedRoles ? { allowedRoles } : {});
      if (auth.error) return auth.error;

      await connectDB();
      const id = await resolveId(params);
      if (!mongoose.isValidObjectId(id)) {
        return NextResponse.json({ success: false, message: 'Record not found' }, { status: 404 });
      }
      const item = await Model.findById(id).lean();
      if (!item) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
      return NextResponse.json({ success: true, data: item });
    } catch (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
  }

  async function updateHandler(req, { params }) {
    try {
      const auth = await authenticateRequest(req, allowedRoles ? { allowedRoles } : {});
      if (auth.error) return auth.error;

      await connectDB();
      const id = await resolveId(params);
      if (!mongoose.isValidObjectId(id)) {
        return NextResponse.json({ success: false, message: 'Record not found' }, { status: 404 });
      }
      let payload = await parseRequestBody(req);
      if (beforeUpdate) {
        const result = await beforeUpdate(payload, id, auth.user);
        if (result instanceof NextResponse) return result;
        payload = result || payload;
      }
      const updated = await Model.findByIdAndUpdate(id, payload, { new: true, runValidators: true });
      if (!updated) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
      return NextResponse.json({ success: true, data: updated });
    } catch (error) {
      const status = error.status || (error.name === 'ValidationError' ? 400 : 500);
      return NextResponse.json({ success: false, message: error.message }, { status });
    }
  }

  async function DELETE(req, { params }) {
    try {
      const auth = await authenticateRequest(req, {
        requireCanDelete: true,
        ...(allowedRoles ? { allowedRoles } : {}),
      });
      if (auth.error) return auth.error;

      await connectDB();
      const id = await resolveId(params);
      if (!mongoose.isValidObjectId(id)) {
        return NextResponse.json({ success: false, message: 'Record not found' }, { status: 404 });
      }
      const deleted = await Model.findByIdAndDelete(id);
      if (!deleted) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
      if (afterDelete) await afterDelete(deleted, id);
      return NextResponse.json({ success: true, data: {} });
    } catch (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
  }

  return { GET, PUT: updateHandler, PATCH: updateHandler, DELETE };
}
