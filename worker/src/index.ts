import { handleTranslate } from './translate';

export interface Env {
  AI: Ai;
  TRANSLATION_CACHE: KVNamespace;
  RATE_LIMIT: KVNamespace;
  BUDGET: KVNamespace;
  MODEL_BINDING: string;
  PROMPT_VERSION: string;
  RATE_LIMIT_PER_MIN: string;
  DAILY_TOKEN_BUDGET: string;
  ALLOWED_ORIGINS: string;
}

function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  if (origin && allowed.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    };
  }
  return {};
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);

    if (origin && !allowed.includes(origin)) {
      return new Response('Forbidden', { status: 403 });
    }

    const cors = corsHeaders(origin, allowed);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/translate' && request.method === 'POST') {
      if (!origin || !allowed.includes(origin)) {
        return new Response('Forbidden', { status: 403 });
      }
      const res = await handleTranslate(request, env, ctx);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      res.headers.set('Access-Control-Expose-Headers', 'Server-Timing');
      return res;
    }

    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response('lingua-lens-worker', { status: 200, headers: cors });
    }

    return new Response('Not Found', { status: 404, headers: cors });
  },
};
