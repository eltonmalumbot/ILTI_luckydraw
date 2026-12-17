import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import {
  setRedisClientForTesting,
  resetRedisClientForTesting,
} from '../lib/redis.js';
import {
  buildWheelSlices,
  computeTargetRotation,
  getSliceIndexAtPointer,
} from '../public/js/wheel.js';

import loginHandler from '../api/admin/login.js';
import stateHandler from '../api/admin/state.js';
import resetHandler from '../api/admin/reset.js';
import participantsIndexHandler from '../api/admin/participants/index.js';
import participantByIdHandler from '../api/admin/participants/[id].js';
import prizesIndexHandler from '../api/admin/prizes/index.js';
import prizeByIdHandler from '../api/admin/prizes/[id].js';
import playIndexHandler from '../api/play/[token]/index.js';
import playSpinHandler from '../api/play/[token]/spin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

class MockUpstashRedis {
  constructor() {
    this.map = new Map();
  }

  async get(key) {
    if (!this.map.has(key)) return null;
    const raw = this.map.get(key);
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch {
        return raw;
      }
    }
    return raw;
  }

  async set(key, value, options = {}) {
    if (options && options.nx && this.map.has(key)) {
      return null;
    }
    const stored = typeof value === 'string' ? value : JSON.stringify(value);
    this.map.set(key, stored);
    return 'OK';
  }

  async del(...keys) {
    let count = 0;
    for (const key of keys) {
      if (this.map.delete(key)) {
        count += 1;
      }
    }
    return count;
  }
}

async function invokeHandler(handler, { method = 'GET', url = '/', headers = {}, body, query = {} }) {
  const payloadText =
    body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const req = Readable.from(payloadText ? [Buffer.from(payloadText, 'utf8')] : []);
  req.method = method;
  req.url = url;
  req.query = query;
  req.headers = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );

  let statusCode = 200;
  const resHeaders = {};
  let rawBody = '';

  const res = {
    setHeader(name, value) {
      resHeaders[name.toLowerCase()] = value;
    },
    getHeader(name) {
      return resHeaders[name.toLowerCase()];
    },
    end(chunk = '') {
      rawBody += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk || '');
    },
  };

  Object.defineProperty(res, 'statusCode', {
    get() {
      return statusCode;
    },
    set(val) {
      statusCode = val;
    },
  });

  await handler(req, res);

  let json = null;
  try {
    json = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    json = null;
  }

  return { status: statusCode, headers: resHeaders, body: json, rawBody };
}

test.describe('ILTI Lucky Draw API & Wheel Tests', () => {
  const TEST_PASSWORD = 'sandi-natal-rahasia-2026';
  let prevPassword;

  test.beforeEach(() => {
    prevPassword = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_PASSWORD = TEST_PASSWORD;
    setRedisClientForTesting(new MockUpstashRedis());
  });

  test.afterEach(() => {
    resetRedisClientForTesting();
    if (prevPassword === undefined) {
      delete process.env.ADMIN_PASSWORD;
    } else {
      process.env.ADMIN_PASSWORD = prevPassword;
    }
  });

  async function loginAdmin() {
    const res = await invokeHandler(loginHandler, {
      method: 'POST',
      url: '/api/admin/login',
      body: { password: TEST_PASSWORD },
    });
    assert.equal(res.status, 200);
    assert.ok(res.body?.token);
    return res.body.token;
  }

  test('Admin login menolak sandi salah, menerima sandi benar, dan menolak akses tanpa token', async () => {
    const badLogin = await invokeHandler(loginHandler, {
      method: 'POST',
      url: '/api/admin/login',
      body: { password: 'salah-password' },
    });
    assert.equal(badLogin.status, 401);
    assert.ok(badLogin.body.error);

    const noAuthState = await invokeHandler(stateHandler, {
      method: 'GET',
      url: '/api/admin/state',
    });
    assert.equal(noAuthState.status, 401);

    const badTokenState = await invokeHandler(stateHandler, {
      method: 'GET',
      url: '/api/admin/state',
      headers: { authorization: 'Bearer invalid.token' },
    });
    assert.equal(badTokenState.status, 401);

    const methodCheck = await invokeHandler(loginHandler, {
      method: 'GET',
      url: '/api/admin/login',
    });
    assert.equal(methodCheck.status, 405);

    const token = await loginAdmin();
    const okState = await invokeHandler(stateHandler, {
      method: 'GET',
      url: '/api/admin/state',
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(okState.status, 200);
    assert.equal(okState.headers['cache-control'], 'no-store, no-cache, must-revalidate');
    assert.equal(okState.body.maxParticipants, 3);
    assert.equal(okState.body.prizes.length, 3);
    assert.deepEqual(
      okState.body.prizes.map((p) => p.name),
      ['Voucher Rp100.000', 'Coklat Natal', 'Mug Tahun Baru']
    );
  });

  test('CRUD hadiah & validasi duplikat serta proteksi hadiah yang dipakai peserta', async () => {
    const token = await loginAdmin();
    const auth = { authorization: `Bearer ${token}` };

    const addRes = await invokeHandler(prizesIndexHandler, {
      method: 'POST',
      url: '/api/admin/prizes',
      headers: auth,
      body: { name: 'Hampers Kue Kering' },
    });
    assert.equal(addRes.status, 201);
    const createdPrize = addRes.body.prize;
    assert.equal(createdPrize.name, 'Hampers Kue Kering');

    const dupRes = await invokeHandler(prizesIndexHandler, {
      method: 'POST',
      url: '/api/admin/prizes',
      headers: auth,
      body: { name: 'hampers kue kering' },
    });
    assert.equal(dupRes.status, 409);

    const editRes = await invokeHandler(prizeByIdHandler, {
      method: 'PUT',
      url: `/api/admin/prizes/${createdPrize.id}`,
      query: { id: createdPrize.id },
      headers: auth,
      body: { name: 'Hampers Natal Premium' },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.prize.name, 'Hampers Natal Premium');

    // Tugaskan hadiah ke peserta lalu pastikan tidak bisa dihapus
    const pRes = await invokeHandler(participantsIndexHandler, {
      method: 'POST',
      url: '/api/admin/participants',
      headers: auth,
      body: { name: 'Sinta Dewi', prizeId: createdPrize.id },
    });
    assert.equal(pRes.status, 201);

    const delBlocked = await invokeHandler(prizeByIdHandler, {
      method: 'DELETE',
      url: `/api/admin/prizes/${createdPrize.id}`,
      query: { id: createdPrize.id },
      headers: auth,
    });
    assert.equal(delBlocked.status, 409);

    // Hapus peserta, lalu hapus hadiah
    await invokeHandler(participantByIdHandler, {
      method: 'DELETE',
      url: `/api/admin/participants/${pRes.body.participant.id}`,
      query: { id: pRes.body.participant.id },
      headers: auth,
    });

    const delOk = await invokeHandler(prizeByIdHandler, {
      method: 'DELETE',
      url: `/api/admin/prizes/${createdPrize.id}`,
      query: { id: createdPrize.id },
      headers: auth,
    });
    assert.equal(delOk.status, 200);
  });

  test('Maksimal 3 peserta, token crypto random, dan keunikan hadiah per peserta', async () => {
    const token = await loginAdmin();
    const auth = { authorization: `Bearer ${token}` };

    const stateRes = await invokeHandler(stateHandler, {
      method: 'GET',
      url: '/api/admin/state',
      headers: auth,
    });
    const prizes = stateRes.body.prizes;

    // Tambah hadiah ke-4 agar bisa test PUT ke hadiah bebas
    const p4Res = await invokeHandler(prizesIndexHandler, {
      method: 'POST',
      url: '/api/admin/prizes',
      headers: auth,
      body: { name: 'Tumbler Emas' },
    });
    const extraPrize = p4Res.body.prize;

    const p1 = await invokeHandler(participantsIndexHandler, {
      method: 'POST',
      url: '/api/admin/participants',
      headers: auth,
      body: { name: 'Andi Wijaya', prizeId: prizes[0].id },
    });
    assert.equal(p1.status, 201);
    assert.match(p1.body.participant.token, /^andi-wijaya-[a-z0-9]{8}$/);
    assert.equal(p1.body.participant.linkPath, `/play/${p1.body.participant.token}`);

    // Tolak hadiah sama untuk peserta kedua
    const dupPrize = await invokeHandler(participantsIndexHandler, {
      method: 'POST',
      url: '/api/admin/participants',
      headers: auth,
      body: { name: 'Budi Pratama', prizeId: prizes[0].id },
    });
    assert.equal(dupPrize.status, 409);

    const p2 = await invokeHandler(participantsIndexHandler, {
      method: 'POST',
      url: '/api/admin/participants',
      headers: auth,
      body: { name: 'Budi Pratama', prizeId: prizes[1].id },
    });
    assert.equal(p2.status, 201);

    const p3 = await invokeHandler(participantsIndexHandler, {
      method: 'POST',
      url: '/api/admin/participants',
      headers: auth,
      body: { name: 'Citra Lestari', prizeId: prizes[2].id },
    });
    assert.equal(p3.status, 201);

    // Tolak peserta ke-4
    const p4 = await invokeHandler(participantsIndexHandler, {
      method: 'POST',
      url: '/api/admin/participants',
      headers: auth,
      body: { name: 'Dodi Kurniawan', prizeId: extraPrize.id },
    });
    assert.equal(p4.status, 400);

    // Tolak PUT peserta ke hadiah peserta lain
    const badPut = await invokeHandler(participantByIdHandler, {
      method: 'PUT',
      url: `/api/admin/participants/${p1.body.participant.id}`,
      query: { id: p1.body.participant.id },
      headers: auth,
      body: { prizeId: prizes[1].id },
    });
    assert.equal(badPut.status, 409);

    // Izinkan PUT ke hadiah yang belum dipakai
    const okPut = await invokeHandler(participantByIdHandler, {
      method: 'PUT',
      url: `/api/admin/participants/${p1.body.participant.id}`,
      query: { id: p1.body.participant.id },
      headers: auth,
      body: { prizeId: extraPrize.id },
    });
    assert.equal(okPut.status, 200);
    assert.equal(okPut.body.participant.prizeName, 'Tumbler Emas');
  });

  test('Keamanan anti-bocor hadiah, spin sekali, concurrency atomik, status admin & reset', async () => {
    const token = await loginAdmin();
    const auth = { authorization: `Bearer ${token}` };

    const stateRes = await invokeHandler(stateHandler, {
      method: 'GET',
      url: '/api/admin/state',
      headers: auth,
    });
    const prizes = stateRes.body.prizes;

    const p1Res = await invokeHandler(participantsIndexHandler, {
      method: 'POST',
      url: '/api/admin/participants',
      headers: auth,
      body: { name: 'Maria Magdalena', prizeId: prizes[1].id },
    });
    const p2Res = await invokeHandler(participantsIndexHandler, {
      method: 'POST',
      url: '/api/admin/participants',
      headers: auth,
      body: { name: 'Yusuf Hakim', prizeId: prizes[2].id },
    });

    const p1 = p1Res.body.participant;
    const p2 = p2Res.body.participant;

    // 1. Token tidak valid -> 404
    const notFoundGet = await invokeHandler(playIndexHandler, {
      method: 'GET',
      url: '/api/play/token-palsu-123',
      query: { token: 'token-palsu-123' },
    });
    assert.equal(notFoundGet.status, 404);

    const notFoundSpin = await invokeHandler(playSpinHandler, {
      method: 'POST',
      url: '/api/play/token-palsu-123/spin',
      query: { token: 'token-palsu-123' },
    });
    assert.equal(notFoundSpin.status, 404);

    // 2. GET /api/play/[token] hanya mengembalikan name dan hasSpun
    const playBefore = await invokeHandler(playIndexHandler, {
      method: 'GET',
      url: `/api/play/${p1.token}`,
      query: { token: p1.token },
    });
    assert.equal(playBefore.status, 200);
    assert.deepEqual(Object.keys(playBefore.body).sort(), ['hasSpun', 'name']);
    assert.equal(playBefore.body.name, 'Maria Magdalena');
    assert.equal(playBefore.body.hasSpun, false);

    // 3. Spin pertama menghasilkan hadiah sesuai admin
    const spin1 = await invokeHandler(playSpinHandler, {
      method: 'POST',
      url: `/api/play/${p1.token}/spin`,
      query: { token: p1.token },
    });
    assert.equal(spin1.status, 200);
    assert.equal(spin1.body.alreadySpun, false);
    assert.equal(spin1.body.prize.name, 'Coklat Natal');
    assert.ok(Array.isArray(spin1.body.wheelPrizes));
    assert.equal(spin1.body.wheelPrizes.length, 3);

    // 4. GET setelah spin tetap tidak membocorkan hadiah
    const playAfter = await invokeHandler(playIndexHandler, {
      method: 'GET',
      url: `/api/play/${p1.token}`,
      query: { token: p1.token },
    });
    assert.equal(playAfter.status, 200);
    assert.deepEqual(Object.keys(playAfter.body).sort(), ['hasSpun', 'name']);
    assert.equal(playAfter.body.hasSpun, true);

    // 5. Spin kedua mengembalikan hadiah & waktu yang sama tanpa catat ulang
    const spin2 = await invokeHandler(playSpinHandler, {
      method: 'POST',
      url: `/api/play/${p1.token}/spin`,
      query: { token: p1.token },
    });
    assert.equal(spin2.status, 200);
    assert.equal(spin2.body.alreadySpun, true);
    assert.equal(spin2.body.prize.name, 'Coklat Natal');
    assert.equal(spin2.body.spunAt, spin1.body.spunAt);

    // 6. 10 panggilan spin paralel pada peserta p2 hanya mencatat tepat 1 kali
    const concurrentSpins = await Promise.all(
      Array.from({ length: 10 }, () =>
        invokeHandler(playSpinHandler, {
          method: 'POST',
          url: `/api/play/${p2.token}/spin`,
          query: { token: p2.token },
        })
      )
    );
    const freshWins = concurrentSpins.filter((r) => r.body.alreadySpun === false);
    const repeatWins = concurrentSpins.filter((r) => r.body.alreadySpun === true);
    assert.equal(freshWins.length, 1);
    assert.equal(repeatWins.length, 9);
    for (const r of concurrentSpins) {
      assert.equal(r.status, 200);
      assert.equal(r.body.prize.name, 'Mug Tahun Baru');
      assert.equal(r.body.spunAt, freshWins[0].body.spunAt);
    }

    // 7. Admin melihat status "Sudah memutar" & tidak bisa ubah hadiah peserta yang sudah spin
    const afterState = await invokeHandler(stateHandler, {
      method: 'GET',
      url: '/api/admin/state',
      headers: auth,
    });
    assert.equal(afterState.body.participants[0].hasSpun, true);
    assert.equal(afterState.body.participants[0].wonPrizeName, 'Coklat Natal');

    const editSpunBlocked = await invokeHandler(participantByIdHandler, {
      method: 'PUT',
      url: `/api/admin/participants/${p1.id}`,
      query: { id: p1.id },
      headers: auth,
      body: { prizeId: prizes[0].id },
    });
    assert.equal(editSpunBlocked.status, 409);

    // 8. Reset status spin memungkinkan peserta memutar lagi
    const resetRes = await invokeHandler(resetHandler, {
      method: 'POST',
      url: '/api/admin/reset',
      headers: auth,
    });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.body.ok, true);
    assert.equal(resetRes.body.resetCount, 2);

    const playAfterReset = await invokeHandler(playIndexHandler, {
      method: 'GET',
      url: `/api/play/${p1.token}`,
      query: { token: p1.token },
    });
    assert.equal(playAfterReset.body.hasSpun, false);

    const spinAfterReset = await invokeHandler(playSpinHandler, {
      method: 'POST',
      url: `/api/play/${p1.token}/spin`,
      query: { token: p1.token },
    });
    assert.equal(spinAfterReset.body.alreadySpun, false);
    assert.equal(spinAfterReset.body.prize.name, 'Coklat Natal');
  });

  test('File halaman peserta tidak mengandung daftar atau contoh nama hadiah', async () => {
    const [playHtml, playJs, wheelJs] = await Promise.all([
      fs.readFile(path.join(PROJECT_ROOT, 'public/play.html'), 'utf8'),
      fs.readFile(path.join(PROJECT_ROOT, 'public/js/play.js'), 'utf8'),
      fs.readFile(path.join(PROJECT_ROOT, 'public/js/wheel.js'), 'utf8'),
    ]);

    const combined = `${playHtml}\n${playJs}\n${wheelJs}`;
    for (const samplePrize of ['Voucher Rp100.000', 'Coklat Natal', 'Mug Tahun Baru']) {
      assert.equal(
        combined.includes(samplePrize),
        false,
        `Ditemukan bocoran nama hadiah "${samplePrize}" di kode frontend peserta.`
      );
    }
  });

  test('Matematika roda undian selalu berhenti tepat pada hadiah pemenang', () => {
    const initialAngles = [0, 0.7, Math.PI, 4.2, 19.5];
    const randomFactors = [0, 0.25, 0.5, 0.75, 0.99];

    for (let prizeCount = 1; prizeCount <= 10; prizeCount += 1) {
      const prizes = Array.from({ length: prizeCount }, (_, idx) => `Hadiah #${idx + 1}`);
      const slices = buildWheelSlices(prizes);
      assert.ok(slices.length >= 5);

      for (const winningPrize of prizes) {
        for (const startRot of initialAngles) {
          for (const rf of randomFactors) {
            const targetRot = computeTargetRotation(startRot, slices, winningPrize, 6, rf);
            assert.ok(targetRot > startRot + Math.PI * 10);
            const landedIndex = getSliceIndexAtPointer(targetRot, slices.length);
            assert.equal(slices[landedIndex], winningPrize);
          }
        }
      }
    }
  });

  test('Foto hadiah bersifat opsional, divalidasi, tidak bocor sebelum spin, dan tampil saat spin', async () => {
    const token = await loginAdmin();
    const auth = { authorization: `Bearer ${token}` };
    const samplePng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

    // Tolak format non-gambar
    const invalidImg = await invokeHandler(prizesIndexHandler, {
      method: 'POST',
      url: '/api/admin/prizes',
      headers: auth,
      body: { name: 'Hadiah Error', imageData: 'https://evil.example/img.png' },
    });
    assert.equal(invalidImg.status, 400);

    // Tambah hadiah DENGAN foto
    const withPhoto = await invokeHandler(prizesIndexHandler, {
      method: 'POST',
      url: '/api/admin/prizes',
      headers: auth,
      body: { name: 'Jam Dinding IKEA', imageData: samplePng },
    });
    assert.equal(withPhoto.status, 201);
    assert.equal(withPhoto.body.prize.imageData, samplePng);

    // Tambah hadiah TANPA foto
    const withoutPhoto = await invokeHandler(prizesIndexHandler, {
      method: 'POST',
      url: '/api/admin/prizes',
      headers: auth,
      body: { name: 'Emas 0,1 Gram' },
    });
    assert.equal(withoutPhoto.status, 201);
    assert.equal(withoutPhoto.body.prize.imageData, null);

    // Pasangkan hadiah berfoto ke peserta
    const pRes = await invokeHandler(participantsIndexHandler, {
      method: 'POST',
      url: '/api/admin/participants',
      headers: auth,
      body: { name: 'Elton', prizeId: withPhoto.body.prize.id },
    });
    assert.equal(pRes.status, 201);
    const pToken = pRes.body.participant.token;

    // Sebelum spin: GET /api/play/[token] TIDAK boleh mengandung imageData
    const preSpin = await invokeHandler(playIndexHandler, {
      method: 'GET',
      url: `/api/play/${pToken}`,
      query: { token: pToken },
    });
    assert.equal(preSpin.status, 200);
    assert.deepEqual(Object.keys(preSpin.body).sort(), ['hasSpun', 'name']);

    // Saat spin: POST /api/play/[token]/spin mengembalikan imageData
    const spin1 = await invokeHandler(playSpinHandler, {
      method: 'POST',
      url: `/api/play/${pToken}/spin`,
      query: { token: pToken },
    });
    assert.equal(spin1.status, 200);
    assert.equal(spin1.body.prize.name, 'Jam Dinding IKEA');
    assert.equal(spin1.body.prize.imageData, samplePng);

    // Revisit tetap mengembalikan imageData yang sama
    const spin2 = await invokeHandler(playSpinHandler, {
      method: 'POST',
      url: `/api/play/${pToken}/spin`,
      query: { token: pToken },
    });
    assert.equal(spin2.status, 200);
    assert.equal(spin2.body.alreadySpun, true);
    assert.equal(spin2.body.prize.imageData, samplePng);

    // Edit hadiah untuk menghapus foto (imageData: null)
    const cleared = await invokeHandler(prizeByIdHandler, {
      method: 'PUT',
      url: `/api/admin/prizes/${withPhoto.body.prize.id}`,
      query: { id: withPhoto.body.prize.id },
      headers: auth,
      body: { name: 'Jam Dinding IKEA', imageData: null },
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.prize.imageData, null);
  });
});
