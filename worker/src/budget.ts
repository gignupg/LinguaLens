function dayKey(): string {
  const d = new Date();
  const iso = d.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
  return `budget:${iso}`;
}

export async function isBudgetExhausted(kv: KVNamespace, dailyBudget: number): Promise<boolean> {
  const raw = await kv.get(dayKey());
  const used = raw ? parseInt(raw, 10) : 0;
  return used >= dailyBudget;
}

export async function addTokensUsed(kv: KVNamespace, tokens: number): Promise<void> {
  const key = dayKey();
  const raw = await kv.get(key);
  const used = raw ? parseInt(raw, 10) : 0;
  // 36h TTL so the counter is still readable shortly after midnight for debugging.
  await kv.put(key, String(used + tokens), { expirationTtl: 60 * 60 * 36 });
}
