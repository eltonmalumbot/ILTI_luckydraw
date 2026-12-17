import crypto from 'node:crypto';
import { sendJson } from './http.js';

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function getConfiguredAdminPassword() {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || typeof password !== 'string') {
    const err = new Error('ADMIN_PASSWORD belum diatur di environment variables.');
    err.statusCode = 500;
    err.exposeMessage = 'Konfigurasi kata sandi admin pada server belum tersedia.';
    throw err;
  }
  return password;
}

function getSigningKey() {
  const adminPassword = getConfiguredAdminPassword();
  return crypto
    .createHash('sha256')
    .update(`ilti-luckydraw-session:${adminPassword}`, 'utf8')
    .digest();
}

export function verifyAdminPassword(input) {
  const expected = getConfiguredAdminPassword();
  if (typeof input !== 'string' || input.length === 0) {
    return false;
  }

  const inputHash = crypto.createHash('sha256').update(input, 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(inputHash, expectedHash);
}

export function createAdminToken() {
  const now = Date.now();
  const exp = now + TOKEN_TTL_MS;
  const payload = {
    role: 'admin',
    iat: now,
    exp,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSigningKey())
    .update(payloadB64, 'utf8')
    .digest('base64url');

  return {
    token: `${payloadB64}.${sigB64}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyAdminToken(token) {
  if (!token || typeof token !== 'string') {
    return false;
  }

  let signingKey;
  try {
    signingKey = getSigningKey();
  } catch {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return false;
  }

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return false;
  }

  const expectedSigB64 = crypto
    .createHmac('sha256', signingKey)
    .update(payloadB64, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
  if (sigBuf.length !== expectedBuf.length) {
    return false;
  }
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (payload?.role !== 'admin') {
      return false;
    }
    if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractAdminToken(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (typeof authHeader === 'string') {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match && match[1]) {
      return match[1].trim();
    }
  }

  const customHeader = req.headers?.['x-admin-token'] || req.headers?.['X-Admin-Token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }

  return null;
}

export function requireAdmin(req, res) {
  const token = extractAdminToken(req);
  if (!verifyAdminToken(token)) {
    sendJson(res, 401, {
      error: 'Sesi admin tidak valid atau sudah berakhir. Silakan login kembali.',
    });
    return false;
  }
  return true;
}
