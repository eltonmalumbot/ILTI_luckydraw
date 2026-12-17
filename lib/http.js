const MAX_BODY_BYTES = 512 * 1024;

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.end(JSON.stringify(data));
}

export function sendMethodNotAllowed(res, allowed) {
  res.setHeader('Allow', allowed.join(', '));
  sendJson(res, 405, { error: 'Metode HTTP tidak diizinkan.' });
}

export async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) {
      const text = req.body.toString('utf8').trim();
      if (!text) return {};
      try {
        return JSON.parse(text);
      } catch {
        const err = new Error('Format JSON tidak valid.');
        err.statusCode = 400;
        throw err;
      }
    }
    if (typeof req.body === 'string') {
      const text = req.body.trim();
      if (!text) return {};
      try {
        return JSON.parse(text);
      } catch {
        const err = new Error('Format JSON tidak valid.');
        err.statusCode = 400;
        throw err;
      }
    }
    if (typeof req.body === 'object') {
      return req.body;
    }
  }

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      const err = new Error('Ukuran data terlalu besar.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Format JSON tidak valid.');
    err.statusCode = 400;
    throw err;
  }
}

export function getRouteParam(req, name, regex) {
  const queryVal = req.query?.[name];
  if (Array.isArray(queryVal) && queryVal.length > 0 && queryVal[0]) {
    return String(queryVal[0]);
  }
  if (typeof queryVal === 'string' && queryVal.length > 0) {
    return queryVal;
  }

  if (req.url && regex) {
    const pathname = req.url.split('?')[0];
    const match = pathname.match(regex);
    if (match && match[1]) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return null;
      }
    }
  }

  return null;
}

export function handleApiError(res, err) {
  const status = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
  const message =
    status >= 500
      ? err?.exposeMessage || 'Terjadi kesalahan pada server. Silakan coba lagi.'
      : err.message;
  if (status >= 500) {
    console.error('[API Error]', err);
  }
  sendJson(res, status, { error: message });
}
