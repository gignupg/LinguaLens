import { TranslationClient } from './translationClient';
import { TranslationCache } from './translationCache';

function mockFetchOk(payload) {
  return jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => payload,
  });
}

describe('TranslationClient', () => {
  const baseArgs = () => ({
    cache: new TranslationCache({ schemaVersion: `t${Math.random()}` }),
    workerUrl: 'https://worker.test',
    sourceLang: 'en',
    targetLang: 'de',
    videoId: 'v1',
  });

  test('cache hit returns without fetching', async () => {
    const args = baseArgs();
    await args.cache.put(
      { videoId: 'v1', captionIdx: 0, startChar: 0, endChar: 4, mode: 'word', targetLang: 'de' },
      { translation: 'Hallo' }
    );
    const fetchImpl = jest.fn();
    const client = new TranslationClient({ ...args, fetchImpl });
    const result = await client.translate({
      captionWindow: [{ idx: 0, text: 'Hallo world' }],
      captionIdx: 0,
      span: { startChar: 0, endChar: 4 },
      mode: 'word',
    });
    expect(result.translation).toBe('Hallo');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('cache miss calls the worker and caches result', async () => {
    const args = baseArgs();
    const fetchImpl = mockFetchOk({ translation: 'Ufer' });
    const client = new TranslationClient({ ...args, fetchImpl });
    const result = await client.translate({
      captionWindow: [{ idx: 5, text: 'river bank here' }],
      captionIdx: 5,
      span: { startChar: 6, endChar: 10 },
      mode: 'word',
    });
    expect(result.translation).toBe('Ufer');
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const fetchImpl2 = jest.fn();
    const client2 = new TranslationClient({ ...args, fetchImpl: fetchImpl2 });
    const second = await client2.translate({
      captionWindow: [{ idx: 5, text: 'river bank here' }],
      captionIdx: 5,
      span: { startChar: 6, endChar: 10 },
      mode: 'word',
    });
    expect(second.translation).toBe('Ufer');
    expect(fetchImpl2).not.toHaveBeenCalled();
  });

  test('concurrent identical requests de-duplicate to one network call', async () => {
    const args = baseArgs();
    let resolveFetch;
    const fetchImpl = jest.fn().mockImplementation(
      () =>
        new Promise((r) => {
          resolveFetch = () =>
            r({ ok: true, status: 200, json: async () => ({ translation: 'Ufer' }) });
        })
    );
    const client = new TranslationClient({ ...args, fetchImpl });
    const req = {
      captionWindow: [{ idx: 5, text: 'river bank here' }],
      captionIdx: 5,
      span: { startChar: 6, endChar: 10 },
      mode: 'word',
    };
    const a = client.translate(req);
    const b = client.translate(req);
    // Flush microtasks so both translate() calls reach fetchImpl (cache
    // lookup is async via IndexedDB).
    while (!resolveFetch) await new Promise((r) => setTimeout(r, 0));
    resolveFetch();
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra.translation).toBe('Ufer');
    expect(rb.translation).toBe('Ufer');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test('prefetchSentence fires a sentence-mode request', async () => {
    const args = baseArgs();
    const fetchImpl = mockFetchOk({ translation: 'Ganzer Satz' });
    const client = new TranslationClient({ ...args, fetchImpl });
    await client.prefetchSentence({
      captionWindow: [{ idx: 0, text: 'A whole sentence.' }],
      captionIdx: 0,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.mode).toBe('sentence');
    expect(body.hoveredSpan.startChar).toBe(0);
    expect(body.hoveredSpan.endChar).toBe('A whole sentence.'.length);
  });

  test('worker 429 rejects with a typed error', async () => {
    const args = baseArgs();
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: 'rate_limited', retryAfterSec: 30 }),
    });
    const client = new TranslationClient({ ...args, fetchImpl });
    await expect(
      client.translate({
        captionWindow: [{ idx: 0, text: 'x' }],
        captionIdx: 0,
        span: { startChar: 0, endChar: 1 },
        mode: 'word',
      })
    ).rejects.toMatchObject({ code: 'rate_limited', retryAfterSec: 30 });
  });
});
