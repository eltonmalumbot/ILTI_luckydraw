import { requireAdmin } from '../../../lib/auth.js';
import {
  handleApiError,
  readJsonBody,
  sendJson,
  sendMethodNotAllowed,
} from '../../../lib/http.js';
import { createPrize } from '../../../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendMethodNotAllowed(res, ['POST']);
  }

  if (!requireAdmin(req, res)) {
    return;
  }

  try {
    const body = await readJsonBody(req);
    const prize = await createPrize(body?.name, body?.imageData);
    return sendJson(res, 201, { prize });
  } catch (err) {
    return handleApiError(res, err);
  }
}
