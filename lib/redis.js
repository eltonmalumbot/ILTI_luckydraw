import { Redis } from '@upstash/redis';

let cachedRedis = null;
let cachedConfigKey = '';
let testRedisClient = null;

export function setRedisClientForTesting(client) {
  testRedisClient = client;
}

export function resetRedisClientForTesting() {
  testRedisClient = null;
}

export function getRedis() {
  if (testRedisClient) {
    return testRedisClient;
  }

  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    const err = new Error(
      'Konfigurasi Redis belum lengkap. Pastikan KV_REST_API_URL dan KV_REST_API_TOKEN (atau UPSTASH_REDIS_REST_URL dan UPSTASH_REDIS_REST_TOKEN) sudah diatur.'
    );
    err.statusCode = 500;
    err.exposeMessage =
      'Konfigurasi Upstash Redis belum ditemukan di Vercel (KV_REST_API_URL / KV_REST_API_TOKEN). Pastikan Upstash Redis sudah terhubung lalu lakukan Redeploy.';
    throw err;
  }

  const configKey = `${url}::${token}`;
  if (!cachedRedis || cachedConfigKey !== configKey) {
    cachedRedis = new Redis({ url, token });
    cachedConfigKey = configKey;
  }

  return cachedRedis;
}

export function parseRedisValue(val) {
  if (val === null || val === undefined) {
    return null;
  }
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
}
