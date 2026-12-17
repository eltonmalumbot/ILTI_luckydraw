import { requireAdmin } from '../../../lib/auth.js';
import {
  handleApiError,
  readJsonBody,
  sendJson,
  sendMethodNotAllowed,
} from '../../../lib/http.js';
import { createParticipant } from '../../../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendMethodNotAllowed(res, ['POST']);
  }

  if (!requireAdmin(req, res)) {
    return;
  }

  try {
    const body = await readJsonBody(req);
    const participant = await createParticipant({
      name: body?.name,
      prizeId: body?.prizeId,
    });
    return sendJson(res, 201, { participant });
  } catch (err) {
    return handleApiError(res, err);
  }
}
