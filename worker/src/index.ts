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

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    return new Response('lingua-lens-worker', { status: 200 });
  },
};
