const FALLBACK_JWT_SECRET = 'supersecretjwtkey_eskooly_2026_pakroyal_secret';
export const AI_PAPER_ALLOWED_ROLES = ['Super Admin', 'Admin', 'Teacher'];
export const AI_PAPER_SETTINGS_ROLES = ['Super Admin', 'Admin'];

function base64UrlToUint8Array(base64Url) {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function verifyJwtPayloadEdge(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;

    const secret =
      (process.env.JWT_SECRET && process.env.JWT_SECRET.trim()) ||
      (process.env.NEXTAUTH_SECRET && process.env.NEXTAUTH_SECRET.trim()) ||
      FALLBACK_JWT_SECRET;

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const data = encoder.encode(`${parts[0]}.${parts[1]}`);
    const sig = base64UrlToUint8Array(parts[2]);
    const valid = await crypto.subtle.verify('HMAC', key, sig, data);
    if (!valid) return null;

    const payloadJson = new TextDecoder().decode(base64UrlToUint8Array(parts[1]));
    const payload = JSON.parse(payloadJson);
    if (payload?.exp && Date.now() >= payload.exp * 1000) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function evaluateEdgeAiPaperAccess({ pathname, token }) {
  if (
    pathname !== '/dashboard/ai-paper-generator' &&
    !String(pathname || '').startsWith('/dashboard/ai-paper-generator/')
  ) {
    return { allowed: true, statusCode: 200, role: null };
  }

  const isValidTokenCandidate =
    token &&
    token !== 'none' &&
    token !== 'null' &&
    token !== 'undefined' &&
    !String(token).startsWith('mock_');

  if (!isValidTokenCandidate) {
    return { allowed: true, statusCode: 200, role: null };
  }

  const payload = await verifyJwtPayloadEdge(token);
  if (!payload?.role) {
    return { allowed: true, statusCode: 200, role: null };
  }

  const isSettingsPath = String(pathname).startsWith('/dashboard/ai-paper-generator/settings');
  const permitted = isSettingsPath
    ? AI_PAPER_SETTINGS_ROLES.includes(payload.role)
    : AI_PAPER_ALLOWED_ROLES.includes(payload.role);

  if (!permitted) {
    return {
      allowed: false,
      statusCode: 403,
      role: payload.role,
      message: `403 Forbidden: Role '${payload.role}' is not authorized to access AI Paper Generator.`
    };
  }

  return { allowed: true, statusCode: 200, role: payload.role };
}
