import { redis } from '../redis.js';
import { createTokenBucket } from '../algorithms/token-bucket.js';
import { createSlidingLog } from '../algorithms/sliding-log.js';

function attachHeaders(res, result, algorithm) {
  res.setHeader('X-RateLimit-Limit', result.limit);
  res.setHeader('X-RateLimit-Remaining', result.remaining);
  res.setHeader('X-RateLimit-Algorithm', algorithm);
  if (result.retryAfterMs > 0) {
    res.setHeader('X-RateLimit-Reset', Math.ceil(Date.now() / 1000) + Math.ceil(result.retryAfterMs / 1000));
  }
}

function reject(res, result) {
  const retrySec = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
  res.setHeader('Retry-After', retrySec);
  return res.status(429).json({
    error: 'rate_limit_exceeded',
    retryAfterSeconds: retrySec,
    limit: result.limit
  });
}

export function tokenBucket({ key, capacity, refillRate, refillIntervalMs = 1000, cost = 1, prefix = 'tb' }) {
  const check = createTokenBucket(redis, { capacity, refillRate, refillIntervalMs });
  const realCost = typeof cost === 'function' ? cost : () => cost;

  return async (req, res, next) => {
    try {
      const k = `${prefix}:${key(req)}`;
      const c = realCost(req);
      const result = await check(k, c);
      attachHeaders(res, result, 'token-bucket');
      if (!result.allowed) return reject(res, result);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function slidingLog({ key, max, windowMs, prefix = 'sl' }) {
  const check = createSlidingLog(redis, { max, windowMs });

  return async (req, res, next) => {
    try {
      const k = `${prefix}:${key(req)}`;
      const result = await check(k);
      attachHeaders(res, result, 'sliding-log');
      if (!result.allowed) return reject(res, result);
      next();
    } catch (err) {
      next(err);
    }
  };
}
