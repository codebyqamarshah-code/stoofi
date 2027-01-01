import crypto from 'crypto';
import mongoose from 'mongoose';
import { connectDB } from './db.js';

const GRIDFS_BUCKET_NAME = 'digital_textbooks';

export function getMaxPdfSizeBytes() {
  const mb = Number(process.env.AI_PAPER_MAX_PDF_MB || 25);
  const safeMb = Number.isFinite(mb) && mb >= 1 && mb <= 100 ? mb : 25;
  return safeMb * 1024 * 1024;
}

export function getR2Config() {
  const accountId = String(process.env.R2_ACCOUNT_ID || '').trim();
  const customEndpoint = String(process.env.R2_ENDPOINT || process.env.S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  const accessKeyId = String(process.env.R2_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(process.env.R2_SECRET_ACCESS_KEY || process.env.S3_SECRET_ACCESS_KEY || '').trim();
  const bucketName = String(process.env.R2_BUCKET_NAME || process.env.S3_BUCKET_NAME || '').trim();
  const region = String(process.env.S3_REGION || 'auto').trim() || 'auto';

  const endpoint = customEndpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
  const configured = Boolean(endpoint && accessKeyId && secretAccessKey && bucketName);

  return {
    configured,
    endpoint,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    region
  };
}

export function isR2Configured() {
  return getR2Config().configured;
}

export function getStorageStatusSummary() {
  const r2 = getR2Config();
  const maxMb = Math.round(getMaxPdfSizeBytes() / (1024 * 1024));
  return {
    activeProvider: r2.configured ? 'cloudflare-r2' : 'mongodb-gridfs',
    providerLabel: r2.configured
      ? 'Cloudflare R2 Object Storage (S3-Compatible)'
      : 'MongoDB GridFS Binary Chunk Storage (Safe Persistent Fallback)',
    r2Configured: r2.configured,
    bucketName: r2.configured ? r2.bucketName : GRIDFS_BUCKET_NAME,
    maxPdfSizeMb: maxMb,
    requiredEnvVars: [
      'R2_ACCOUNT_ID',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_BUCKET_NAME'
    ]
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// AWS Signature Version 4 Helpers for Cloudflare R2 / S3-Compatible Storage
// ─────────────────────────────────────────────────────────────────────────────

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function hmacSha256Hex(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest('hex');
}

function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function encodeS3KeyPath(key) {
  return String(key || '')
    .split('/')
    .filter(Boolean)
    .map(encodeRfc3986)
    .join('/');
}

export function buildSignedS3Request({
  method,
  endpoint,
  bucketName,
  key,
  region = 'auto',
  accessKeyId,
  secretAccessKey,
  body = Buffer.alloc(0),
  contentType = '',
  now = new Date()
}) {
  const urlObj = new URL(endpoint);
  const basePath = urlObj.pathname.replace(/\/+$/, '');
  const encodedBucket = encodeRfc3986(bucketName);
  const encodedKey = encodeS3KeyPath(key);
  const canonicalUri = `${basePath}/${encodedBucket}/${encodedKey}`;

  const isoBasic = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = isoBasic.slice(0, 8);
  const payloadBuffer = Buffer.isBuffer(body) ? body : Buffer.from(body || '');
  const payloadHash = sha256Hex(payloadBuffer);

  const headersToSign = {
    host: urlObj.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': isoBasic
  };
  if (contentType) {
    headersToSign['content-type'] = contentType;
  }

  const sortedHeaderNames = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((h) => `${h}:${String(headersToSign[h]).trim()}\n`)
    .join('');
  const signedHeaders = sortedHeaderNames.join(';');

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    isoBasic,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256Hex(kSigning, stringToSign);

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const requestHeaders = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': isoBasic,
    Authorization: authorization
  };
  if (contentType) {
    requestHeaders['Content-Type'] = contentType;
  }

  return {
    url: `${urlObj.origin}${canonicalUri}`,
    headers: requestHeaders
  };
}

async function uploadToR2({ buffer, storageKey, contentType }) {
  const cfg = getR2Config();
  if (!cfg.configured) {
    throw new Error('Cloudflare R2 storage is not configured.');
  }

  const signed = buildSignedS3Request({
    method: 'PUT',
    endpoint: cfg.endpoint,
    bucketName: cfg.bucketName,
    key: storageKey,
    region: cfg.region,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    body: buffer,
    contentType: contentType || 'application/pdf'
  });

  const res = await fetch(signed.url, {
    method: 'PUT',
    headers: signed.headers,
    body: buffer
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`R2 upload failed (${res.status}): ${errBody.slice(0, 200) || res.statusText}`);
  }

  return {
    storageProvider: 'cloudflare-r2',
    storageKey,
    storageBucket: cfg.bucketName,
    gridFsFileId: ''
  };
}

async function downloadFromR2({ storageKey, bucketName }) {
  const cfg = getR2Config();
  if (!cfg.configured) {
    throw new Error('Cloudflare R2 credentials are missing; cannot retrieve R2 object.');
  }

  const signed = buildSignedS3Request({
    method: 'GET',
    endpoint: cfg.endpoint,
    bucketName: bucketName || cfg.bucketName,
    key: storageKey,
    region: cfg.region,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey
  });

  const res = await fetch(signed.url, {
    method: 'GET',
    headers: signed.headers
  });

  if (!res.ok) {
    throw new Error(`R2 download failed (${res.status})`);
  }

  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function deleteFromR2({ storageKey, bucketName }) {
  const cfg = getR2Config();
  if (!cfg.configured || !storageKey) return;

  const signed = buildSignedS3Request({
    method: 'DELETE',
    endpoint: cfg.endpoint,
    bucketName: bucketName || cfg.bucketName,
    key: storageKey,
    region: cfg.region,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey
  });

  const res = await fetch(signed.url, {
    method: 'DELETE',
    headers: signed.headers
  });

  if (!res.ok && res.status !== 404) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`R2 delete failed (${res.status}): ${errBody.slice(0, 160)}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MongoDB GridFS Binary Chunk Storage (Persistent Non-Base64 Fallback)
// ─────────────────────────────────────────────────────────────────────────────

async function getGridFsBucket() {
  await connectDB();
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not active for GridFS storage.');
  }
  return new mongoose.mongo.GridFSBucket(db, {
    bucketName: GRIDFS_BUCKET_NAME,
    chunkSizeBytes: 255 * 1024
  });
}

async function uploadToGridFs({ buffer, storageKey, contentType, metadata = {} }) {
  const bucket = await getGridFsBucket();

  const fileId = await new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(storageKey, {
      contentType: contentType || 'application/pdf',
      metadata: {
        ...metadata,
        contentType: contentType || 'application/pdf',
        uploadedAt: new Date().toISOString()
      }
    });

    uploadStream.on('error', reject);
    uploadStream.on('finish', () => resolve(String(uploadStream.id)));
    uploadStream.end(buffer);
  });

  return {
    storageProvider: 'mongodb-gridfs',
    storageKey,
    storageBucket: GRIDFS_BUCKET_NAME,
    gridFsFileId: fileId
  };
}

async function downloadFromGridFs({ gridFsFileId, storageKey }) {
  if (!gridFsFileId && !storageKey) {
    throw new Error('Missing GridFS file identifier (gridFsFileId or storageKey).');
  }
  const bucket = await getGridFsBucket();

  const downloadStream =
    gridFsFileId && mongoose.Types.ObjectId.isValid(gridFsFileId)
      ? bucket.openDownloadStream(new mongoose.Types.ObjectId(gridFsFileId))
      : bucket.openDownloadStreamByName(storageKey);

  const chunks = [];
  await new Promise((resolve, reject) => {
    downloadStream.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    downloadStream.on('error', reject);
    downloadStream.on('end', resolve);
  });

  const combined = Buffer.concat(chunks);
  if (combined.length === 0) {
    throw new Error(`GridFS PDF stream for "${storageKey || gridFsFileId}" returned 0 bytes.`);
  }
  return combined;
}

async function deleteFromGridFs({ gridFsFileId, storageKey }) {
  const bucket = await getGridFsBucket();

  const safeDelete = async (id) => {
    try {
      await bucket.delete(id);
    } catch (err) {
      if (!/FileNotFound|file not found/i.test(String(err?.message || ''))) {
        throw err;
      }
    }
  };

  if (gridFsFileId && mongoose.Types.ObjectId.isValid(gridFsFileId)) {
    await safeDelete(new mongoose.Types.ObjectId(gridFsFileId));
    return;
  }

  if (storageKey) {
    const files = await bucket.find({ filename: storageKey }).toArray();
    for (const f of files) {
      await safeDelete(f._id);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public Storage Adapter API
// ─────────────────────────────────────────────────────────────────────────────

export function buildSafeStorageKey(originalFileName = 'textbook.pdf', prefix = 'textbooks') {
  const base = String(originalFileName || 'textbook.pdf')
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'textbook';
  const rand = crypto.randomBytes(6).toString('hex');
  return `${prefix}/${Date.now()}-${rand}-${base}.pdf`;
}

export function computeBufferSha256(buffer) {
  return sha256Hex(buffer);
}

export async function storeTextbookPdf({ buffer, fileName, contentType = 'application/pdf', metadata = {} }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Cannot store empty PDF buffer.');
  }
  const storageKey = buildSafeStorageKey(fileName, 'textbooks');

  if (isR2Configured()) {
    return uploadToR2({ buffer, storageKey, contentType });
  }
  return uploadToGridFs({ buffer, storageKey, contentType, metadata });
}

export async function retrieveTextbookPdf({ storageProvider, storageKey, storageBucket, gridFsFileId }) {
  if (storageProvider === 'cloudflare-r2') {
    return downloadFromR2({ storageKey, bucketName: storageBucket });
  }
  return downloadFromGridFs({ gridFsFileId, storageKey });
}

export async function removeTextbookPdf({ storageProvider, storageKey, storageBucket, gridFsFileId }) {
  if (storageProvider === 'cloudflare-r2') {
    await deleteFromR2({ storageKey, bucketName: storageBucket });
    return;
  }
  await deleteFromGridFs({ gridFsFileId, storageKey });
}
