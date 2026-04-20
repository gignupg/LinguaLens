import { describe, expect, it } from 'vitest';
import { buildCacheKey } from '../src/cacheKey';
import type { TranslateRequest } from '../src/schema';

const base: TranslateRequest = {
  sourceLang: 'en',
  targetLang: 'de',
  videoId: 'v1',
  captionWindow: [{ idx: 0, text: 'Hi.' }],
  hoveredCaptionIdx: 0,
  hoveredSpan: { startChar: 0, endChar: 2 },
  mode: 'word',
};

describe('buildCacheKey', () => {
  it('is deterministic', async () => {
    const a = await buildCacheKey(base, 'v1', '@cf/google/gemma-4-26b-a4b-it');
    const b = await buildCacheKey(base, 'v1', '@cf/google/gemma-4-26b-a4b-it');
    expect(a).toBe(b);
  });

  it('changes when promptVersion changes', async () => {
    const a = await buildCacheKey(base, 'v1', '@cf/google/gemma-4-26b-a4b-it');
    const b = await buildCacheKey(base, 'v2', '@cf/google/gemma-4-26b-a4b-it');
    expect(a).not.toBe(b);
  });

  it('changes when model changes', async () => {
    const a = await buildCacheKey(base, 'v1', '@cf/google/gemma-4-26b-a4b-it');
    const b = await buildCacheKey(base, 'v1', '@cf/google/gemma-other');
    expect(a).not.toBe(b);
  });

  it('changes when caption text changes', async () => {
    const a = await buildCacheKey(base, 'v1', 'm');
    const b = await buildCacheKey(
      { ...base, captionWindow: [{ idx: 0, text: 'Different.' }] },
      'v1',
      'm',
    );
    expect(a).not.toBe(b);
  });

  it('changes when mode changes', async () => {
    const a = await buildCacheKey({ ...base, mode: 'word' }, 'v1', 'm');
    const b = await buildCacheKey({ ...base, mode: 'sentence' }, 'v1', 'm');
    expect(a).not.toBe(b);
  });

  it('is independent of videoId (same caption text reuses across videos)', async () => {
    const a = await buildCacheKey({ ...base, videoId: 'vA' }, 'v1', 'm');
    const b = await buildCacheKey({ ...base, videoId: 'vB' }, 'v1', 'm');
    expect(a).toBe(b);
  });
});
