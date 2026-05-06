-- Sliding Window Log atômico
-- KEYS[1] = chave
-- ARGV[1] = max
-- ARGV[2] = windowMs
-- ARGV[3] = now_ms
-- ARGV[4] = id único da request

local key   = KEYS[1]
local max   = tonumber(ARGV[1])
local win   = tonumber(ARGV[2])
local now   = tonumber(ARGV[3])
local id    = ARGV[4]

local cutoff = now - win
redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)

local count = redis.call('ZCARD', key)
local allowed = 0
if count < max then
  redis.call('ZADD', key, now, id)
  count = count + 1
  allowed = 1
end

redis.call('PEXPIRE', key, win + 1000)

local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local reset_ms = win
if oldest[2] then
  reset_ms = (tonumber(oldest[2]) + win) - now
end

return { allowed, tostring(count), tostring(max), tostring(reset_ms) }
