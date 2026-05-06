import IORedis from 'ioredis';

export const redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
  enableAutoPipelining: true
});

redis.on('error', (err) => console.error('redis error', err.message));
