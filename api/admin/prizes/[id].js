import { requireAdmin } from '../../../lib/auth.js';
import {
  getRouteParam,
  handleApiError,
  readJsonBody,
  sendJson,
  sendMethodNotAllowed,
} from '../../../lib/http.js';
import { deletePrize, updatePrize } from '../../../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'PUT' && req.method !== 'DELETE') {
    return sendMethodNotAllowed(res, ['PUT', 'DELETE']);
  }

  if (!requireAdmin(req, res)) {
    return;
  }

  try {
    const id = getRouteParam(req, 'id', /\/api\/admin\/prizes\/([^/]+)\/?$/);
    if (!id) {
      return sendJson(res, 400, { error: 'ID hadiah tidak valid.' });
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      const prize = await updatePrize(id, body?.name, body?.imageData);
      return sendJson(res, 200, { prize });
    }

    const result = await deletePrize(id);
    return sendJson(res, 200, result);
  } catch (err) {
    return handleApiError(res, err);
  }
}
