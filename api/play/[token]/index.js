import {
  getRouteParam,
  handleApiError,
  sendJson,
  sendMethodNotAllowed,
} from '../../../lib/http.js';
import { getPlayParticipant } from '../../../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendMethodNotAllowed(res, ['GET']);
  }

  try {
    const token = getRouteParam(req, 'token', /\/api\/play\/([^/]+)\/?$/);
    const participant = await getPlayParticipant(token);
    if (!participant) {
      return sendJson(res, 404, { error: 'Link undian tidak ditemukan.' });
    }

    return sendJson(res, 200, {
      name: participant.name,
      hasSpun: participant.hasSpun,
    });
  } catch (err) {
    return handleApiError(res, err);
  }
}
