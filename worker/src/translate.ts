import { TranslateRequestSchema, TranslateResponseSchema } from './schema';
import { buildPrompt, PROMPT_VERSION } from './prompt';
import { buildCacheKey } from './cacheKey';
import { checkRateLimit } from './rateLimit';
import { isBudgetExhausted, addTokensUsed } from './budget';
import type { Env } from './index';

// Test-only override for the AI binding. Workers AI has no local Miniflare
// simulator in @cloudflare/vitest-pool-workers@0.4.x, and mutations to the
// `env` object from `cloudflare:test` do not propagate into SELF.fetch — so
// integration tests inject a fake here instead.
export const _test: { ai: { run: (...args: unknown[]) => Promise<unknown> } | null } = { ai: null };

export async function handleTranslate(request: Request, env: Env): Promise<Response> {
  const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
  const rl = await checkRateLimit(env.RATE_LIMIT, clientIp, parseInt(env.RATE_LIMIT_PER_MIN, 10));
  if (!rl.allowed) {
    return json({ error: 'rate_limited', retryAfterSec: rl.retryAfterSec }, 429);
  }

  if (await isBudgetExhausted(env.BUDGET, parseInt(env.DAILY_TOKEN_BUDGET, 10))) {
    return json({ error: 'daily_budget_exhausted', retryAfterSec: 60 * 60 }, 429);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const parsed = TranslateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: 'invalid_request', details: parsed.error.flatten() }, 400);
  }
  const req = parsed.data;

  const cacheKey = await buildCacheKey(req, PROMPT_VERSION, env.MODEL_BINDING);
  const cached = await env.TRANSLATION_CACHE.get(cacheKey, 'json');
  if (cached) {
    return json({ ...cached, cached: true });
  }

  const { system, user } = buildPrompt(req);

  const ai = _test.ai ?? env.AI;
  let raw: string;
  try {
    const aiRes = (await ai.run(env.MODEL_BINDING as keyof AiModels, {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_object' },
    } as never)) as {
      response?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    raw = aiRes.response ?? aiRes.choices?.[0]?.message?.content ?? '';
  } catch (err) {
    console.error('AI call failed', err);
    return json({ error: 'upstream_failed' }, 502);
  }

  let parsedResp: unknown;
  try {
    parsedResp = JSON.parse(raw);
  } catch {
    console.error('AI raw response not JSON:', JSON.stringify(raw).slice(0, 800));
    return json({ error: 'upstream_bad_json' }, 502);
  }

  const respCheck = TranslateResponseSchema.safeParse(parsedResp);
  if (!respCheck.success) {
    return json({ error: 'upstream_bad_shape' }, 502);
  }

  const result = {
    ...respCheck.data,
    model: env.MODEL_BINDING,
    promptVersion: PROMPT_VERSION,
  };

  await env.TRANSLATION_CACHE.put(cacheKey, JSON.stringify(result), {
    expirationTtl: 60 * 60 * 24 * 30,
  });

  const promptChars = system.length + user.length;
  const responseChars = raw.length;
  await addTokensUsed(env.BUDGET, Math.ceil((promptChars + responseChars) / 4));

  return json({ ...result, cached: false });
}

function json(obj: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}
