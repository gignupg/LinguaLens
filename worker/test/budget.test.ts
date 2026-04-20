import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { isBudgetExhausted, addTokensUsed } from '../src/budget';

describe('budget', () => {
  it('starts un-exhausted', async () => {
    const exhausted = await isBudgetExhausted(env.BUDGET, 1000);
    expect(exhausted).toBe(false);
  });

  it('reports exhausted once budget is hit', async () => {
    await addTokensUsed(env.BUDGET, 1000);
    const exhausted = await isBudgetExhausted(env.BUDGET, 500);
    expect(exhausted).toBe(true);
  });

  it('accumulates across calls within the same day', async () => {
    await addTokensUsed(env.BUDGET, 100);
    await addTokensUsed(env.BUDGET, 200);
    const exhausted = await isBudgetExhausted(env.BUDGET, 250);
    expect(exhausted).toBe(true);
  });
});
