# Mini-projeto: Rate Limiter do Zero

> Mini-projeto do Módulo 17. Implementa **Token Bucket** e **Sliding Window Log** do zero, com scripts Lua atômicos no Redis. Middleware Express plugável, headers padrão (RFC 6585), testes de unidade e teste de carga com k6.

---

## O problema

`express-rate-limit` resolve o caso simples, mas você não sabe o que está embaixo, e ele falha em duas situações comuns:

1. **Múltiplas instâncias atrás de load balancer** — o store em memória dá limite multiplicado pelo número de réplicas.
2. **Atrás de proxy/sslh** — `req.ip` é sempre `127.0.0.1`, então rate limit por IP limita o servidor inteiro.

Aqui implementamos do zero, atomicamente, com Redis distribuído e chave configurável.

---

## Algoritmos implementados

### Token Bucket
- **Para**: API geral. Aceita burst legítimo, controla taxa média.
- **Parâmetros**: `capacity` (burst máximo), `refillRate` (tokens/s).
- **Lua atômico**: 1 round-trip Redis com decisão completa.
- **Caso real**: cliente abre dashboard com 30 chamadas paralelas — se `capacity=30`, todas passam. Ataque sustentado de 100 req/s estabiliza em `refillRate`.

### Sliding Window Log
- **Para**: Login, brute force, operações caras de IA.
- **Parâmetros**: `max` (limite na janela), `windowMs` (tamanho da janela).
- **Lua atômico**: ZREMRANGEBYSCORE + ZCARD + ZADD num único eval.
- **Caso real**: 5 tentativas de login por email a cada 15min. Precisão exata, sem burst de borda.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Runtime | Node.js 20 + ESM |
| API | Express 4 |
| Store | Redis 7 (atomicidade via Lua) |
| Cliente Redis | ioredis 5 |
| Logs | pino |
| Teste de carga | k6 |

---

## Como rodar

```bash
# 1. dependências
npm install

# 2. .env
cp .env.example .env

# 3. Redis
docker compose up -d

# 4. start
npm start

# 5. testar
curl -i 'http://localhost:3000/api/test?user=alice'
# headers que você verá:
#   HTTP/1.1 200 OK
#   X-RateLimit-Limit: 20
#   X-RateLimit-Remaining: 19
#   X-RateLimit-Algorithm: token-bucket

# disparando burst de 25 chamadas
for i in {1..25}; do curl -s -o /dev/null -w "%{http_code} " 'http://localhost:3000/api/test?user=alice'; done
# resultado esperado: 20 vezes 200, 5 vezes 429
```

---

## Endpoints de demonstração

| Rota | Algoritmo | Limite | Chave |
|---|---|---|---|
| `GET /api/test?user=X` | Token Bucket | capacity=20, refill=2/s | query `user` |
| `POST /login` | Sliding Log | 5 req / 15min | email do body |
| `POST /ai/generate` | Token Bucket | capacity=10, refill=10/min | `userId` do body |
| `GET /health` | nenhum | — | — |

### Testando o login (brute force)

```bash
for i in {1..7}; do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/login \
    -H 'Content-Type: application/json' \
    -d '{"email":"alice@x.com","password":"wrong"}'
done

# resultado: 401, 401, 401, 401, 401, 429, 429
# (5 tentativas, depois Sliding Log corta)
```

### Testando o custo variável de IA

```bash
# request "barata" — 1 token
curl -X POST http://localhost:3000/ai/generate \
  -H 'Content-Type: application/json' \
  -d '{"userId":"u1","tokens":500}'

# request "cara" — 5 tokens
curl -X POST http://localhost:3000/ai/generate \
  -H 'Content-Type: application/json' \
  -d '{"userId":"u1","tokens":4500}'
```

`cost` é função do request — você cobra tokens proporcionais ao trabalho.

---

## Testes

```bash
npm test
```

Cobre:
- Token Bucket permite até a capacidade e bloqueia o resto.
- Token Bucket recarrega ao longo do tempo.
- Token Bucket isola chaves diferentes.
- Sliding Log permite até max e bloqueia.
- Sliding Log janela desliza após windowMs.
- **Atomicidade**: 50 chamadas paralelas respeitam exatamente `capacity=10`. Se o Lua não fosse atômico, esse teste falharia com race condition.

---

## Teste de carga (k6)

Pré-requisito: `brew install k6` (ou equivalente).

```bash
npm run loadtest
```

Cenário: 50 VUs × 200 iterações no `GET /api/test`. Capacidade 20.
Esperado: ~20 status 200, ~180 status 429.

```
✓ status 200 or 429
✓ has rate-limit header
http_reqs{status:200}........: 20
http_reqs{status:429}........: 180
```

---

## Decisões registradas

| Decisão | Por quê |
|---|---|
| Lua em vez de WATCH/MULTI | Lua é mais simples, mais rápido, e padrão da indústria (Redis cell rate limiter, BullMQ usam Lua) |
| Token Bucket como default | Aceita burst legítimo do cliente, controla taxa média — UX melhor que Sliding Log |
| Sliding Log para login | Precisão exata é mais importante que memória neste caso (poucos eventos, alta criticidade) |
| Chave configurável via função | Flexível: por user, por IP, por email, por API key, por tenant |
| Headers RFC 6585 + draft ratelimit | Permite cliente inteligente (axios-rate-limit) se auto-limitar |
| `cost` opcional como função | Cobra tokens proporcionais ao trabalho (modelo OpenAI) |

---

## Como evoluir (sugestões para portfólio)

1. **Tier dinâmico**: limit lido do banco por `user.plan` (free/pro/enterprise), com cache no Redis.
2. **Quota mensal**: combinar Token Bucket (rate por segundo) com counter mensal (cota total) — modelo OpenAI/Stripe.
3. **Backpressure**: em vez de 429 imediato, enfileirar a request por até X segundos antes de rejeitar.
4. **Métricas Prometheus**: counters `rate_limit_total`, `rate_limit_rejected`, top-K chaves abusivas.
5. **Distributed clock skew**: em cluster Redis, timestamp local vs `TIME` do Redis pode drift — usar `TIME` no Lua.

---

## O que falar em entrevista

> "Implementei Token Bucket e Sliding Window Log do zero, ambos com scripts Lua atômicos no Redis. Atomicidade é crítica: GET-INCR-EXPIRE em comandos separados sofre race condition em concorrência alta — escrevi um teste com 50 chamadas paralelas que prova que `capacity=10` deixa passar exatamente 10. Middleware Express plugável que expõe headers `X-RateLimit-Limit/Remaining/Reset` e `Retry-After` conforme RFC 6585. Dois trade-offs cruciais: (1) Token Bucket aceita burst legítimo, ideal para API geral; Sliding Log é preciso e zero-tolerant a burst, ideal para login. (2) No KVM2 com sslh, escolhi `email` ou `userId` como chave em vez de IP — sslh entrega 127.0.0.1 para tudo, então rate limit por IP limitaria o servidor inteiro."

---

## Referências cruzadas

- Aulas HTML: `../aulas/01-fundamentos.html`, `../aulas/02-pratica.html`
- Checklist: `../checklist.md`
- Caso real KVM2 sslh: feedback memory 'KVM2 nunca rate limit por IP' (afeta Causidix, Zarvel, Veredix, Jurimetria)
- RFC 6585 (status 429 + Retry-After): https://www.rfc-editor.org/rfc/rfc6585
