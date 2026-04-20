import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { checkRateLimit } from '../src/rateLimit';

describe('rateLimit', () => {
  it('allows under the limit', async () => {
    for (let i = 0; i < 5; i++) {
      const result = await checkRateLimit(env.RATE_LIMIT, '1.2.3.4', 10);
      expect(result.allowed).toBe(true);
    }
  });

  it('blocks once the limit is reached', async () => {
    const ip = '5.6.7.8';
    for (let i = 0; i < 3; i++) {
      const result = await checkRateLimit(env.RATE_LIMIT, ip, 3);
      expect(result.allowed).toBe(true);
    }
    const blocked = await checkRateLimit(env.RATE_LIMIT, ip, 3);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it('isolates per-IP counters', async () => {
    for (let i = 0; i < 3; i++) {
      await checkRateLimit(env.RATE_LIMIT, '9.9.9.9', 3);
    }
    const other = await checkRateLimit(env.RATE_LIMIT, '1.1.1.1', 3);
    expect(other.allowed).toBe(true);
  });
});
