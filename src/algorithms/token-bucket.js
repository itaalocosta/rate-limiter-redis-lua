import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = readFileSync(path.join(__dirname, 'token-bucket.lua'), 'utf8');

export function createTokenBucket(redis, { capacity, refillRate, refillIntervalMs = 1000 }) {
  if (!capacity || !refillRate) throw new Error('capacity and refillRate are required');
  const ratePerSec = refillRate * (1000 / refillIntervalMs);

  return async function check(key, cost = 1) {
    const [allowed, tokensStr, , retryAfterStr] = await redis.eval(
      SCRIPT, 1, key,
      capacity, ratePerSec, Date.now(), cost
    );
    return {
      allowed: allowed === 1,
      remaining: Math.max(0, Math.floor(Number(tokensStr))),
      limit: capacity,
      retryAfterMs: Number(retryAfterStr)
    };
  };
}
