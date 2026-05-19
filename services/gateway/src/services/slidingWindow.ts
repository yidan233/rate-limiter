import { getRedis } from './redis';

export interface WindowResult {
  allowed: boolean;
  remaining: number;
  count: number;
  resetAt: number; // unix seconds
}

// Fixed-window counter using Redis INCR + EXPIRE.
// INCR is atomic by itself — no Lua needed.
// Trade-off vs sliding window: quota resets at fixed intervals, so a burst
// at the tail of one window + the head of the next can exceed the per-window
// limit by up to 2×. Acceptable for most APIs; use sliding window if you need
// strict per-second precision.
export async function checkSlidingWindow(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<WindowResult> {
  const redis = getRedis();

  const count = await redis.incr(key);

  // Only set the TTL on the very first request — subsequent calls leave the
  // existing expiry alone so the window doesn't keep resetting.
  if (count === 1) {
    await redis.expire(key, windowSeconds);
  }

  const ttl = await redis.ttl(key);
  // ttl is -1 if the key somehow lost its expiry; fall back to full window.
  const resetAt = Math.floor(Date.now() / 1000) + (ttl > 0 ? ttl : windowSeconds);

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    count,
    resetAt,
  };
}
