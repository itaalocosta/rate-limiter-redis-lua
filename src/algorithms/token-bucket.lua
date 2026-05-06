-- Token Bucket atômico
-- KEYS[1] = chave
-- ARGV[1] = capacity
-- ARGV[2] = rate (tokens por segundo)
-- ARGV[3] = now_ms
-- ARGV[4] = cost (tokens consumidos por esta request)

local key       = KEYS[1]
local capacity  = tonumber(ARGV[1])
local rate      = tonumber(ARGV[2])
local now_ms    = tonumber(ARGV[3])
local cost      = tonumber(ARGV[4])

local data   = redis.call('HMGET', key, 'tokens', 'ts')
local tokens = tonumber(data[1])
local last   = tonumber(data[2])

if tokens == nil then
  tokens = capacity
  last   = now_ms
end

local elapsed = math.max(0, now_ms - last)
tokens = math.min(capacity, tokens + (elapsed * rate / 1000.0))

local allowed = 0
if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
end

redis.call('HMSET', key, 'tokens', tokens, 'ts', now_ms)
local ttl_ms = math.ceil(capacity * 1000.0 / rate) + 1000
redis.call('PEXPIRE', key, ttl_ms)

local retry_after_ms = 0
if allowed == 0 then
  retry_after_ms = math.ceil((cost - tokens) * 1000.0 / rate)
end

return { allowed, tostring(tokens), tostring(capacity), tostring(retry_after_ms) }
