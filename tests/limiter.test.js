import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { redis } from '../src/redis.js';
import { createTokenBucket } from '../src/algorithms/token-bucket.js';
import { createSlidingLog } from '../src/algorithms/sliding-log.js';

before(async () => {
  await redis.flushdb();
});

after(async () => {
  await redis.quit();
});

beforeEach(async () => {
  await redis.flushdb();
});

test('token bucket: permite até a capacidade e depois 429', async () => {
  const check = createTokenBucket(redis, { capacity: 5, refillRate: 1 });
  const results = [];
  for (let i = 0; i < 8; i++) results.push(await check('alice'));

  const allowed = results.filter(r => r.allowed).length;
  const blocked = results.filter(r => !r.allowed).length;

  assert.equal(allowed, 5, 'os 5 primeiros passam (capacidade)');
  assert.equal(blocked, 3, 'os 3 seguintes são bloqueados');
});

test('token bucket: recarrega ao longo do tempo', async () => {
  const check = createTokenBucket(redis, { capacity: 2, refillRate: 10 });

  await check('bob');
  await check('bob');
  const r1 = await check('bob');
  assert.equal(r1.allowed, false, 'esgotou o balde');

  await new Promise(r => setTimeout(r, 250));
  const r2 = await check('bob');
  assert.equal(r2.allowed, true, 'após 250ms (>1 token recarregado), permite de novo');
});

test('token bucket: chaves diferentes não interferem', async () => {
  const check = createTokenBucket(redis, { capacity: 2, refillRate: 1 });

  await check('user-A');
  await check('user-A');
  const blockedA = await check('user-A');
  const allowedB = await check('user-B');

  assert.equal(blockedA.allowed, false);
  assert.equal(allowedB.allowed, true, 'user-B tem balde próprio');
});

test('sliding log: permite até max e bloqueia o resto', async () => {
  const check = createSlidingLog(redis, { max: 3, windowMs: 1000 });

  const r1 = await check('login:alice');
  const r2 = await check('login:alice');
  const r3 = await check('login:alice');
  const r4 = await check('login:alice');

  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, true);
  assert.equal(r4.allowed, false, '4ª tentativa em < 1s deve falhar');
});

test('sliding log: janela desliza — após windowMs libera', async () => {
  const check = createSlidingLog(redis, { max: 2, windowMs: 200 });

  await check('login:carol');
  await check('login:carol');
  const blocked = await check('login:carol');
  assert.equal(blocked.allowed, false);

  await new Promise(r => setTimeout(r, 250));
  const allowed = await check('login:carol');
  assert.equal(allowed.allowed, true, 'após windowMs, log antigo expira e permite de novo');
});

test('atomicidade: 50 chamadas paralelas respeitam exatamente capacity=10', async () => {
  const check = createTokenBucket(redis, { capacity: 10, refillRate: 0.1 });
  const results = await Promise.all(
    Array.from({ length: 50 }, () => check('parallel-key'))
  );
  const allowed = results.filter(r => r.allowed).length;
  assert.equal(allowed, 10, 'exatos 10 permitidos sob 50 conexões paralelas — atomicidade do Lua confirmada');
});
