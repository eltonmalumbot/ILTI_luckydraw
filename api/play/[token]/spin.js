import {
  getRouteParam,
  handleApiError,
  sendJson,
  sendMethodNotAllowed,
} from '../../../lib/http.js';
import { spinParticipant } from '../../../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendMethodNotAllowed(res, ['POST']);
  }

  try {
    const token = getRouteParam(req, 'token', /\/api\/play\/([^/]+)\/spin\/?$/);
    const result = await spinParticipant(token);
    return sendJson(res, 200, result);
  } catch (err) {
    return handleApiError(res, err);
  }
}
