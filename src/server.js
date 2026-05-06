import express from 'express';
import { tokenBucket, slidingLog } from './middleware/limiter.js';
import logger from './logger.js';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ ok: true }));

app.get('/api/test',
  tokenBucket({
    key: (req) => req.query.user ?? 'anon',
    capacity: 20,
    refillRate: 2
  }),
  (_req, res) => res.json({ ok: true, ts: Date.now() })
);

app.post('/login',
  slidingLog({
    key: (req) => `login:${(req.body.email ?? 'unknown').toLowerCase()}`,
    max: 5,
    windowMs: 15 * 60 * 1000
  }),
  (req, res) => {
    if (req.body.password === 'correct') return res.json({ ok: true });
    res.status(401).json({ error: 'invalid_credentials' });
  }
);

app.post('/ai/generate',
  tokenBucket({
    key: (req) => `ai:${req.body.userId ?? 'anon'}`,
    capacity: 10,
    refillRate: 10 / 60,
    cost: (req) => Math.ceil((req.body.tokens ?? 1000) / 1000)
  }),
  (_req, res) => res.json({ ok: true, generated: 'mock-output' })
);

app.use((err, _req, res, _next) => {
  logger.error({ err: err.message }, 'middleware error');
  res.status(500).json({ error: 'internal' });
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  logger.info({ port }, 'rate-limiter API ready');
  logger.info('endpoints:');
  logger.info(`  GET  http://localhost:${port}/api/test?user=alice  (token bucket 20/burst, 2/s)`);
  logger.info(`  POST http://localhost:${port}/login                (sliding log 5/15min por email)`);
  logger.info(`  POST http://localhost:${port}/ai/generate          (token bucket 10/min por user)`);
});
