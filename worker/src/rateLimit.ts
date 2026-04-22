export type RateLimitResult =
  | { allowed: true; remaining: number; key: string; current: number }
  | { allowed: false; retryAfterSec: number };

/**
 * Per-IP fixed-window rate limiter backed by KV. Window: 1 minute.
 * Split into a read-only check and a write to keep the increment off the
 * critical path (callers should bump via ctx.waitUntil).
 */
export async function checkRateLimit(
  kv: KVNamespace,
  ip: string,
  perMinuteLimit: number,
): Promise<RateLimitResult> {
  const nowMs = Date.now();
  const minuteEpoch = Math.floor(nowMs / 60_000);
  const key = `rl:${ip}:${minuteEpoch}`;

  const currentRaw = await kv.get(key);
  const current = currentRaw ? parseInt(currentRaw, 10) : 0;

  if (current >= perMinuteLimit) {
    const nextWindowMs = (minuteEpoch + 1) * 60_000;
    const retryAfterSec = Math.max(1, Math.ceil((nextWindowMs - nowMs) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, remaining: perMinuteLimit - current - 1, key, current };
}

export async function bumpRateLimit(kv: KVNamespace, key: string, current: number): Promise<void> {
  await kv.put(key, String(current + 1), { expirationTtl: 90 });
}
