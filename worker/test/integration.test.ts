import { SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { _test } from '../src/translate';

// Env vars (ALLOWED_ORIGINS, RATE_LIMIT_PER_MIN, etc.) are set in
// worker/wrangler.test.toml — mutations via `env` from cloudflare:test do
// not propagate to SELF.fetch in @cloudflare/vitest-pool-workers@0.4.x.
const VALID_ORIGIN = 'chrome-extension://test-extension-id';

afterEach(() => {
  vi.restoreAllMocks();
  _test.ai = null;
});

function mockAiSuccess(payload: unknown) {
  _test.ai = { run: vi.fn().mockResolvedValue({ response: JSON.stringify(payload) }) };
}

function validBody() {
  return {
    sourceLang: 'en',
    targetLang: 'de',
    videoId: 'v1',
    captionWindow: [
      { idx: 11, text: 'He walked through the park.' },
      { idx: 12, text: 'He sat on the bank.' },
      { idx: 13, text: 'The river flowed slowly.' },
    ],
    hoveredCaptionIdx: 12,
    hoveredSpan: { startChar: 14, endChar: 18 },
    mode: 'word',
  };
}

describe('POST /translate', () => {
  it('rejects disallowed origin with 403', async () => {
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'POST',
      headers: { Origin: 'https://evil.com', 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody()),
    });
    expect(res.status).toBe(403);
  });

  it('rejects missing origin on POST with 403', async () => {
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody()),
    });
    expect(res.status).toBe(403);
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'POST',
      headers: { Origin: VALID_ORIGIN, 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    expect(res.status).toBe(400);
  });

  it('rejects schema-invalid body with 400', async () => {
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'POST',
      headers: { Origin: VALID_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...validBody(), mode: 'paragraph' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns structured JSON on happy path', async () => {
    mockAiSuccess({ translation: 'Ufer', lemma: 'bank', partOfSpeech: 'noun' });
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'POST',
      headers: { Origin: VALID_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody()),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(VALID_ORIGIN);
    const json = (await res.json()) as any;
    expect(json.translation).toBe('Ufer');
    expect(json.model).toBe('@cf/google/gemma-4-26b-a4b-it');
    expect(json.promptVersion).toBe('v2');
    expect(json.cached).toBe(false);
  });

  it('returns cached=true on second identical request', async () => {
    mockAiSuccess({ translation: 'Ufer' });
    const body = JSON.stringify(validBody());
    const headers = { Origin: VALID_ORIGIN, 'Content-Type': 'application/json' };

    const a = await SELF.fetch('https://example.com/translate', { method: 'POST', headers, body });
    expect(((await a.json()) as any).cached).toBe(false);

    const b = await SELF.fetch('https://example.com/translate', { method: 'POST', headers, body });
    expect(((await b.json()) as any).cached).toBe(true);
  });

  it('handles OPTIONS preflight', async () => {
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'OPTIONS',
      headers: { Origin: VALID_ORIGIN },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(VALID_ORIGIN);
  });
});
