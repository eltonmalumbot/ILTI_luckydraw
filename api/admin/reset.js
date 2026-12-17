import { requireAdmin } from '../../lib/auth.js';
import { handleApiError, sendJson, sendMethodNotAllowed } from '../../lib/http.js';
import { resetAllSpins } from '../../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendMethodNotAllowed(res, ['POST']);
  }

  if (!requireAdmin(req, res)) {
    return;
  }

  try {
    const { resetCount } = await resetAllSpins();
    return sendJson(res, 200, { ok: true, resetCount });
  } catch (err) {
    return handleApiError(res, err);
  }
}
