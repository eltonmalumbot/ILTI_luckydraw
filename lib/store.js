import crypto from 'node:crypto';
import { getRedis, parseRedisValue } from './redis.js';

export const MAX_PARTICIPANTS = 3;

export const KEYS = {
  INITIALIZED: 'ilti:ld:initialized',
  PRIZES: 'ilti:ld:prizes',
  PARTICIPANTS: 'ilti:ld:participants',
  spinKey: (participantId) => `ilti:ld:spin:${participantId}`,
};

const DEFAULT_PRIZES = ['Voucher Rp100.000', 'Coklat Natal', 'Mug Tahun Baru'];

export class AppError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}

function normalizeText(value, fieldLabel, maxLength = 80) {
  if (typeof value !== 'string') {
    throw new AppError(400, `${fieldLabel} wajib diisi.`);
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    throw new AppError(400, `${fieldLabel} tidak boleh kosong.`);
  }
  if (trimmed.length > maxLength) {
    throw new AppError(400, `${fieldLabel} maksimal ${maxLength} karakter.`);
  }
  return trimmed;
}

const MAX_IMAGE_DATA_LENGTH = 350_000;
const IMAGE_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const SHORT_TOKEN_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function normalizeImageData(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new AppError(400, 'Format foto hadiah tidak valid.');
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > MAX_IMAGE_DATA_LENGTH) {
    throw new AppError(400, 'Ukuran foto hadiah terlalu besar. Gunakan gambar yang lebih kecil.');
  }
  if (!IMAGE_DATA_URL_REGEX.test(trimmed)) {
    throw new AppError(400, 'Format foto hadiah harus berupa gambar JPG, PNG, WEBP, atau GIF.');
  }
  return trimmed;
}

export function slugifyName(name) {
  const slug = String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18)
    .replace(/-+$/g, '');

  return slug || 'peserta';
}

function generateShortRandomCode(length = 8) {
  const alphabetLen = SHORT_TOKEN_ALPHABET.length;
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen;
  let result = '';

  while (result.length < length) {
    const bytes = crypto.randomBytes(length * 2);
    for (let i = 0; i < bytes.length && result.length < length; i += 1) {
      if (bytes[i] < maxValidByte) {
        result += SHORT_TOKEN_ALPHABET[bytes[i] % alphabetLen];
      }
    }
  }

  return result;
}

export function generateParticipantToken(name) {
  return `${slugifyName(name)}-${generateShortRandomCode(8)}`;
}

export async function ensureInitialized(redis) {
  const claimed = await redis.set(KEYS.INITIALIZED, '1', { nx: true });
  if (claimed === 'OK') {
    const existing = parseRedisValue(await redis.get(KEYS.PRIZES));
    if (!Array.isArray(existing) || existing.length === 0) {
      const now = new Date().toISOString();
      const seeded = DEFAULT_PRIZES.map((name) => ({
        id: `pr_${crypto.randomBytes(6).toString('hex')}`,
        name,
        createdAt: now,
      }));
      await redis.set(KEYS.PRIZES, JSON.stringify(seeded));
    }
  }
}

async function loadPrizes(redis) {
  const raw = parseRedisValue(await redis.get(KEYS.PRIZES));
  return Array.isArray(raw) ? raw : [];
}

async function savePrizes(redis, prizes) {
  await redis.set(KEYS.PRIZES, JSON.stringify(prizes));
}

async function loadParticipants(redis) {
  const raw = parseRedisValue(await redis.get(KEYS.PARTICIPANTS));
  return Array.isArray(raw) ? raw : [];
}

async function saveParticipants(redis, participants) {
  await redis.set(KEYS.PARTICIPANTS, JSON.stringify(participants));
}

async function buildParticipantView(redis, participant, prizesById) {
  const spinRecord = parseRedisValue(await redis.get(KEYS.spinKey(participant.id)));
  const assignedPrize = prizesById.get(participant.prizeId) || null;
  const hasSpun = Boolean(spinRecord);

  return {
    id: participant.id,
    name: participant.name,
    token: participant.token,
    linkPath: `/play/${participant.token}`,
    prizeId: participant.prizeId,
    prizeName: assignedPrize ? assignedPrize.name : null,
    hasSpun,
    spunAt: spinRecord?.spunAt || null,
    wonPrizeName: spinRecord?.prizeName || null,
    createdAt: participant.createdAt,
  };
}

export async function getAdminState() {
  const redis = getRedis();
  await ensureInitialized(redis);

  const [prizes, participants] = await Promise.all([
    loadPrizes(redis),
    loadParticipants(redis),
  ]);

  const prizesById = new Map(prizes.map((prize) => [prize.id, prize]));
  const participantViews = await Promise.all(
    participants.map((participant) => buildParticipantView(redis, participant, prizesById))
  );

  return {
    maxParticipants: MAX_PARTICIPANTS,
    prizes,
    participants: participantViews,
  };
}

export async function createPrize(name, imageData = null) {
  const redis = getRedis();
  await ensureInitialized(redis);

  const cleanName = normalizeText(name, 'Nama hadiah');
  const cleanImage = normalizeImageData(imageData);
  const prizes = await loadPrizes(redis);

  const duplicate = prizes.some(
    (prize) => prize.name.toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new AppError(409, 'Nama hadiah tersebut sudah ada dalam daftar.');
  }

  const newPrize = {
    id: `pr_${crypto.randomBytes(6).toString('hex')}`,
    name: cleanName,
    imageData: cleanImage,
    createdAt: new Date().toISOString(),
  };

  prizes.push(newPrize);
  await savePrizes(redis, prizes);
  return newPrize;
}

export async function updatePrize(id, name, imageData = undefined) {
  const redis = getRedis();
  await ensureInitialized(redis);

  const cleanName = normalizeText(name, 'Nama hadiah');
  const prizes = await loadPrizes(redis);
  const index = prizes.findIndex((prize) => prize.id === id);
  if (index === -1) {
    throw new AppError(404, 'Hadiah tidak ditemukan.');
  }

  const duplicate = prizes.some(
    (prize) => prize.id !== id && prize.name.toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new AppError(409, 'Nama hadiah tersebut sudah digunakan oleh hadiah lain.');
  }

  const nextImage =
    imageData === undefined
      ? prizes[index].imageData || null
      : normalizeImageData(imageData);

  const updated = {
    ...prizes[index],
    name: cleanName,
    imageData: nextImage,
    updatedAt: new Date().toISOString(),
  };

  prizes[index] = updated;
  await savePrizes(redis, prizes);
  return updated;
}

export async function deletePrize(id) {
  const redis = getRedis();
  await ensureInitialized(redis);

  const [prizes, participants] = await Promise.all([
    loadPrizes(redis),
    loadParticipants(redis),
  ]);

  const target = prizes.find((prize) => prize.id === id);
  if (!target) {
    throw new AppError(404, 'Hadiah tidak ditemukan.');
  }

  const assignedParticipant = participants.find((p) => p.prizeId === id);
  if (assignedParticipant) {
    throw new AppError(
      409,
      `Hadiah tidak dapat dihapus karena sedang dipakai oleh peserta ${assignedParticipant.name}. Ubah hadiah peserta terlebih dahulu.`
    );
  }

  const filtered = prizes.filter((prize) => prize.id !== id);
  await savePrizes(redis, filtered);
  return { ok: true, id };
}

export async function createParticipant({ name, prizeId }) {
  const redis = getRedis();
  await ensureInitialized(redis);

  const cleanName = normalizeText(name, 'Nama peserta');
  if (typeof prizeId !== 'string' || !prizeId.trim()) {
    throw new AppError(400, 'Hadiah untuk peserta wajib dipilih.');
  }

  const [prizes, participants] = await Promise.all([
    loadPrizes(redis),
    loadParticipants(redis),
  ]);

  if (participants.length >= MAX_PARTICIPANTS) {
    throw new AppError(400, `Maksimal ${MAX_PARTICIPANTS} peserta sudah tercapai.`);
  }

  const chosenPrize = prizes.find((prize) => prize.id === prizeId);
  if (!chosenPrize) {
    throw new AppError(400, 'Hadiah yang dipilih tidak ditemukan.');
  }

  const prizeUsed = participants.some((p) => p.prizeId === prizeId);
  if (prizeUsed) {
    throw new AppError(
      409,
      'Hadiah ini sudah dipilih untuk peserta lain. Setiap peserta harus mendapat hadiah yang berbeda.'
    );
  }

  const participant = {
    id: `pt_${crypto.randomBytes(6).toString('hex')}`,
    name: cleanName,
    token: generateParticipantToken(cleanName),
    prizeId: chosenPrize.id,
    createdAt: new Date().toISOString(),
  };

  participants.push(participant);
  await saveParticipants(redis, participants);

  return {
    id: participant.id,
    name: participant.name,
    token: participant.token,
    linkPath: `/play/${participant.token}`,
    prizeId: chosenPrize.id,
    prizeName: chosenPrize.name,
    hasSpun: false,
    spunAt: null,
    wonPrizeName: null,
    createdAt: participant.createdAt,
  };
}

export async function updateParticipant(id, { prizeId, name }) {
  const redis = getRedis();
  await ensureInitialized(redis);

  const [prizes, participants] = await Promise.all([
    loadPrizes(redis),
    loadParticipants(redis),
  ]);

  const index = participants.findIndex((p) => p.id === id);
  if (index === -1) {
    throw new AppError(404, 'Peserta tidak ditemukan.');
  }

  const current = participants[index];
  let nextName = current.name;
  let nextPrizeId = current.prizeId;

  if (name !== undefined) {
    nextName = normalizeText(name, 'Nama peserta');
  }

  if (prizeId !== undefined) {
    if (typeof prizeId !== 'string' || !prizeId.trim()) {
      throw new AppError(400, 'Hadiah untuk peserta wajib dipilih.');
    }

    if (prizeId !== current.prizeId) {
      const existingSpin = parseRedisValue(await redis.get(KEYS.spinKey(id)));
      if (existingSpin) {
        throw new AppError(
          409,
          'Peserta ini sudah memutar undian. Lakukan reset terlebih dahulu untuk mengubah hadiahnya.'
        );
      }

      const chosenPrize = prizes.find((prize) => prize.id === prizeId);
      if (!chosenPrize) {
        throw new AppError(400, 'Hadiah yang dipilih tidak ditemukan.');
      }

      const prizeUsedByOther = participants.some(
        (p) => p.id !== id && p.prizeId === prizeId
      );
      if (prizeUsedByOther) {
        throw new AppError(
          409,
          'Hadiah ini sudah dipilih untuk peserta lain. Setiap peserta harus mendapat hadiah yang berbeda.'
        );
      }

      nextPrizeId = prizeId;
    }
  }

  const updated = {
    ...current,
    name: nextName,
    prizeId: nextPrizeId,
    updatedAt: new Date().toISOString(),
  };

  participants[index] = updated;
  await saveParticipants(redis, participants);

  const prizesById = new Map(prizes.map((prize) => [prize.id, prize]));
  return buildParticipantView(redis, updated, prizesById);
}

export async function deleteParticipant(id) {
  const redis = getRedis();
  await ensureInitialized(redis);

  const participants = await loadParticipants(redis);
  const exists = participants.some((p) => p.id === id);
  if (!exists) {
    throw new AppError(404, 'Peserta tidak ditemukan.');
  }

  const remaining = participants.filter((p) => p.id !== id);
  await saveParticipants(redis, remaining);
  await redis.del(KEYS.spinKey(id));
  return { ok: true, id };
}

export async function resetAllSpins() {
  const redis = getRedis();
  await ensureInitialized(redis);

  const participants = await loadParticipants(redis);
  if (participants.length === 0) {
    return { resetCount: 0 };
  }

  const spinKeys = participants.map((p) => KEYS.spinKey(p.id));
  const existingRecords = await Promise.all(
    spinKeys.map((key) => redis.get(key))
  );
  const resetCount = existingRecords.filter((val) => val !== null && val !== undefined).length;

  await Promise.all(spinKeys.map((key) => redis.del(key)));
  return { resetCount };
}

export async function getPlayParticipant(token) {
  if (typeof token !== 'string' || !token.trim()) {
    return null;
  }

  const redis = getRedis();
  await ensureInitialized(redis);

  const participants = await loadParticipants(redis);
  const participant = participants.find((p) => p.token === token);
  if (!participant) {
    return null;
  }

  const spinRecord = parseRedisValue(await redis.get(KEYS.spinKey(participant.id)));

  // PENTING: Hanya kembalikan nama dan status spin, tanpa informasi hadiah apa pun.
  return {
    name: participant.name,
    hasSpun: Boolean(spinRecord),
  };
}

function buildWheelPrizeList(prizes, ensuredPrizeName) {
  const names = prizes.map((p) => p.name);
  if (ensuredPrizeName && !names.includes(ensuredPrizeName)) {
    names.push(ensuredPrizeName);
  }
  return names;
}

export async function spinParticipant(token) {
  if (typeof token !== 'string' || !token.trim()) {
    throw new AppError(404, 'Link undian tidak ditemukan.');
  }

  const redis = getRedis();
  await ensureInitialized(redis);

  const [prizes, participants] = await Promise.all([
    loadPrizes(redis),
    loadParticipants(redis),
  ]);

  const participant = participants.find((p) => p.token === token);
  if (!participant) {
    throw new AppError(404, 'Link undian tidak ditemukan.');
  }

  const spinKey = KEYS.spinKey(participant.id);
  const existingSpin = parseRedisValue(await redis.get(spinKey));
  if (existingSpin) {
    const matchedPrize = prizes.find((p) => p.id === existingSpin.prizeId);
    const existingImage =
      existingSpin.prizeImage !== undefined
        ? existingSpin.prizeImage
        : matchedPrize?.imageData || null;

    return {
      alreadySpun: true,
      prize: {
        id: existingSpin.prizeId,
        name: existingSpin.prizeName,
        imageData: existingImage,
      },
      spunAt: existingSpin.spunAt,
      wheelPrizes: buildWheelPrizeList(prizes, existingSpin.prizeName),
    };
  }

  const assignedPrize = prizes.find((p) => p.id === participant.prizeId);
  if (!assignedPrize) {
    throw new AppError(409, 'Hadiah untuk peserta ini belum diatur oleh admin.');
  }

  const spinRecord = {
    participantId: participant.id,
    prizeId: assignedPrize.id,
    prizeName: assignedPrize.name,
    prizeImage: assignedPrize.imageData || null,
    spunAt: new Date().toISOString(),
  };

  const lockResult = await redis.set(spinKey, JSON.stringify(spinRecord), { nx: true });
  if (lockResult === 'OK') {
    return {
      alreadySpun: false,
      prize: {
        id: assignedPrize.id,
        name: assignedPrize.name,
        imageData: spinRecord.prizeImage,
      },
      spunAt: spinRecord.spunAt,
      wheelPrizes: buildWheelPrizeList(prizes, assignedPrize.name),
    };
  }

  const concurrentRecord = parseRedisValue(await redis.get(spinKey));
  if (!concurrentRecord) {
    throw new AppError(500, 'Gagal menyimpan hasil undian. Silakan coba lagi.');
  }

  return {
    alreadySpun: true,
    prize: {
      id: concurrentRecord.prizeId,
      name: concurrentRecord.prizeName,
      imageData: concurrentRecord.prizeImage || null,
    },
    spunAt: concurrentRecord.spunAt,
    wheelPrizes: buildWheelPrizeList(prizes, concurrentRecord.prizeName),
  };
}
