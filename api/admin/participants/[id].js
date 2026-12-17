import { requireAdmin } from '../../../lib/auth.js';
import {
  getRouteParam,
  handleApiError,
  readJsonBody,
  sendJson,
  sendMethodNotAllowed,
} from '../../../lib/http.js';
import { deleteParticipant, updateParticipant } from '../../../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'PUT' && req.method !== 'DELETE') {
    return sendMethodNotAllowed(res, ['PUT', 'DELETE']);
  }

  if (!requireAdmin(req, res)) {
    return;
  }

  try {
    const id = getRouteParam(req, 'id', /\/api\/admin\/participants\/([^/]+)\/?$/);
    if (!id) {
      return sendJson(res, 400, { error: 'ID peserta tidak valid.' });
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      const participant = await updateParticipant(id, {
        prizeId: body?.prizeId,
        name: body?.name,
      });
      return sendJson(res, 200, { participant });
    }

    const result = await deleteParticipant(id);
    return sendJson(res, 200, result);
  } catch (err) {
    return handleApiError(res, err);
  }
}
