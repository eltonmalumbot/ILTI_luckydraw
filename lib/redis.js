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

  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    throw new Error(
      'Konfigurasi Redis belum lengkap. Pastikan KV_REST_API_URL dan KV_REST_API_TOKEN sudah diatur.'
    );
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
