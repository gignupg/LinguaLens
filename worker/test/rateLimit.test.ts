import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { checkRateLimit, bumpRateLimit } from '../src/rateLimit';

async function consume(ip: string, limit: number) {
  const r = await checkRateLimit(env.RATE_LIMIT, ip, limit);
  if (r.allowed) await bumpRateLimit(env.RATE_LIMIT, r.key, r.current);
  return r;
}

describe('rateLimit', () => {
  it('allows under the limit', async () => {
    for (let i = 0; i < 5; i++) {
      const result = await consume('1.2.3.4', 10);
      expect(result.allowed).toBe(true);
    }
  });

  it('blocks once the limit is reached', async () => {
    const ip = '5.6.7.8';
    for (let i = 0; i < 3; i++) {
      const result = await consume(ip, 3);
      expect(result.allowed).toBe(true);
    }
    const blocked = await consume(ip, 3);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it('isolates per-IP counters', async () => {
    for (let i = 0; i < 3; i++) {
      await consume('9.9.9.9', 3);
    }
    const other = await consume('1.1.1.1', 3);
    expect(other.allowed).toBe(true);
  });
});
