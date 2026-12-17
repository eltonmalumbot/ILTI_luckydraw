import { requireAdmin } from '../../lib/auth.js';
import { handleApiError, sendJson, sendMethodNotAllowed } from '../../lib/http.js';
import { getAdminState } from '../../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendMethodNotAllowed(res, ['GET']);
  }

  if (!requireAdmin(req, res)) {
    return;
  }

  try {
    const state = await getAdminState();
    return sendJson(res, 200, state);
  } catch (err) {
    return handleApiError(res, err);
  }
}
