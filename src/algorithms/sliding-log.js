import { readFileSync } from 'fs';
import { randomUUID } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = readFileSync(path.join(__dirname, 'sliding-log.lua'), 'utf8');

export function createSlidingLog(redis, { max, windowMs }) {
  if (!max || !windowMs) throw new Error('max and windowMs are required');

  return async function check(key) {
    const id = randomUUID();
    const [allowed, countStr, , resetMsStr] = await redis.eval(
      SCRIPT, 1, key,
      max, windowMs, Date.now(), id
    );
    const count = Number(countStr);
    return {
      allowed: allowed === 1,
      remaining: Math.max(0, max - count),
      limit: max,
      retryAfterMs: allowed === 1 ? 0 : Math.max(0, Number(resetMsStr))
    };
  };
}
