import { createAdminToken, verifyAdminPassword } from '../../lib/auth.js';
import {
  handleApiError,
  readJsonBody,
  sendJson,
  sendMethodNotAllowed,
} from '../../lib/http.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendMethodNotAllowed(res, ['POST']);
  }

  try {
    const body = await readJsonBody(req);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!verifyAdminPassword(password)) {
      return sendJson(res, 401, { error: 'Kata sandi admin salah.' });
    }

    const { token, expiresAt } = createAdminToken();
    return sendJson(res, 200, { token, expiresAt });
  } catch (err) {
    return handleApiError(res, err);
  }
}
