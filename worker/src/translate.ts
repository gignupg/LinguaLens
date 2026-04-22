import { TranslateRequestSchema, TranslateResponseSchema } from './schema';
import { buildPrompt, PROMPT_VERSION } from './prompt';
import { buildCacheKey } from './cacheKey';
import { checkRateLimit, bumpRateLimit } from './rateLimit';
import { isBudgetExhausted, addTokensUsed } from './budget';
import type { Env } from './index';

export const _test: { ai: { run: (...args: unknown[]) => Promise<unknown> } | null } = { ai: null };

type Ctx = { waitUntil(promise: Promise<unknown>): void };

const CACHE_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

function cacheRequestFor(cacheKey: string): Request {
  return new Request(`https://lingua-lens-cache.invalid/${cacheKey}`, { method: 'GET' });
}

export async function handleTranslate(request: Request, env: Env, ctx?: Ctx): Promise<Response> {
  const t0 = Date.now();
  const timings: Record<string, number> = {};
  const mark = (label: string, start: number) => {
    timings[label] = Date.now() - start;
  };

  const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  mark('parse', t0);

  const parsed = TranslateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: 'invalid_request', details: parsed.error.flatten() }, 400);
  }
  const req = parsed.data;

  // Cold path: only check the edge cache (per-POP, ~5-20ms). KV is skipped on
  // read because it's slow (~200ms) and for a single-user deployment the
  // cross-POP hit rate is effectively zero. KV is still written (in waitUntil)
  // as a durable backup / future cross-POP warmup.
  const tKeyStart = Date.now();
  const cacheKey = await buildCacheKey(req, PROMPT_VERSION, env.MODEL_BINDING);
  mark('build_key', tKeyStart);

  const edgeCache = caches.default;
  const cacheReq = cacheRequestFor(cacheKey);
  const tEdge = Date.now();
  const edgeHit = await edgeCache.match(cacheReq);
  mark('edge_lookup', tEdge);

  if (edgeHit) {
    const tRead = Date.now();
    const cached = (await edgeHit.json()) as Record<string, unknown>;
    mark('edge_read', tRead);
    scheduleBackgroundEnforcement(env, ctx, clientIp, 0);
    return json({ ...cached, cached: true }, 200, serverTiming({ ...timings, cache_hit: 1 }, t0));
  }

  const tPrompt = Date.now();
  const { system, user } = buildPrompt(req);
  mark('prompt_build', tPrompt);

  const ai = _test.ai ?? env.AI;
  let raw: string;
  const tAiStart = Date.now();
  try {
    const aiRes = (await ai.run(env.MODEL_BINDING as keyof AiModels, {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_object' },
      // Gemma-4 has enable_thinking:true by default, which adds 6-20s per call.
      // Translation doesn't need reasoning — disable it for speed.
      chat_template_kwargs: { enable_thinking: false },
    } as never)) as {
      response?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    raw = aiRes.response ?? aiRes.choices?.[0]?.message?.content ?? '';
  } catch (err) {
    console.error('AI call failed', err);
    return json({ error: 'upstream_failed' }, 502, serverTiming(timings, t0));
  }
  mark('ai', tAiStart);

  const tParseResp = Date.now();
  let parsedResp: unknown;
  try {
    parsedResp = JSON.parse(raw);
  } catch {
    console.error('AI raw response not JSON:', JSON.stringify(raw).slice(0, 800));
    return json({ error: 'upstream_bad_json' }, 502, serverTiming(timings, t0));
  }

  const respCheck = TranslateResponseSchema.safeParse(parsedResp);
  if (!respCheck.success) {
    return json({ error: 'upstream_bad_shape' }, 502, serverTiming(timings, t0));
  }
  mark('validate_resp', tParseResp);

  const result = {
    ...respCheck.data,
    model: env.MODEL_BINDING,
    promptVersion: PROMPT_VERSION,
  };

  const promptChars = system.length + user.length;
  const responseChars = raw.length;
  const tokensUsed = Math.ceil((promptChars + responseChars) / 4);

  const resultBody = JSON.stringify(result);
  const writeEdge = edgeCache.put(
    cacheReq,
    new Response(resultBody, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `max-age=${CACHE_TTL_SEC}`,
      },
    }),
  );
  const writeKv = env.TRANSLATION_CACHE.put(cacheKey, resultBody, { expirationTtl: CACHE_TTL_SEC });

  if (ctx?.waitUntil) {
    ctx.waitUntil(writeEdge);
    ctx.waitUntil(writeKv);
  }
  scheduleBackgroundEnforcement(env, ctx, clientIp, tokensUsed);

  return json({ ...result, cached: false }, 200, serverTiming(timings, t0));
}

/**
 * Run rate-limit + budget enforcement in the background. We accept a small
 * window of over-limit traffic in exchange for keeping the critical path
 * dependent only on the edge cache + AI call.
 */
function scheduleBackgroundEnforcement(
  env: Env,
  ctx: Ctx | undefined,
  clientIp: string,
  tokensUsed: number,
): void {
  if (!ctx?.waitUntil) return;
  ctx.waitUntil(
    (async () => {
      try {
        const rl = await checkRateLimit(env.RATE_LIMIT, clientIp, parseInt(env.RATE_LIMIT_PER_MIN, 10));
        if (rl.allowed) await bumpRateLimit(env.RATE_LIMIT, rl.key, rl.current);
        if (tokensUsed > 0) await addTokensUsed(env.BUDGET, tokensUsed);
        const exhausted = await isBudgetExhausted(env.BUDGET, parseInt(env.DAILY_TOKEN_BUDGET, 10));
        if (exhausted) console.warn('Daily token budget exhausted');
      } catch (err) {
        console.error('background enforcement failed', err);
      }
    })(),
  );
}

function serverTiming(timings: Record<string, number>, t0: number): Record<string, string> {
  const parts = Object.entries(timings).map(([k, v]) => `${k};dur=${v}`);
  parts.push(`total;dur=${Date.now() - t0}`);
  return { 'Server-Timing': parts.join(', ') };
}

function json(obj: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}
