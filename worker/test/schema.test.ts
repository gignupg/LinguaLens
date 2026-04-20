import { describe, expect, it } from 'vitest';
import { TranslateRequestSchema, TranslateResponseSchema } from '../src/schema';

describe('TranslateRequestSchema', () => {
  const valid = {
    sourceLang: 'en',
    targetLang: 'de',
    videoId: 'dQw4w9WgXcQ',
    captionWindow: [{ idx: 0, text: 'Hello world.' }],
    hoveredCaptionIdx: 0,
    hoveredSpan: { startChar: 0, endChar: 5 },
    mode: 'word' as const,
  };

  it('accepts a valid request', () => {
    expect(() => TranslateRequestSchema.parse(valid)).not.toThrow();
  });

  it('rejects empty captionWindow', () => {
    expect(() =>
      TranslateRequestSchema.parse({ ...valid, captionWindow: [] })
    ).toThrow();
  });

  it('rejects hoveredCaptionIdx not in window', () => {
    expect(() =>
      TranslateRequestSchema.parse({ ...valid, hoveredCaptionIdx: 99 })
    ).toThrow();
  });

  it('rejects hoveredSpan with startChar >= endChar', () => {
    expect(() =>
      TranslateRequestSchema.parse({
        ...valid,
        hoveredSpan: { startChar: 5, endChar: 5 },
      })
    ).toThrow();
  });

  it('rejects invalid mode', () => {
    expect(() =>
      TranslateRequestSchema.parse({ ...valid, mode: 'paragraph' })
    ).toThrow();
  });

  it('rejects hoveredSpan outside the hovered caption text', () => {
    expect(() =>
      TranslateRequestSchema.parse({
        ...valid,
        hoveredSpan: { startChar: 0, endChar: 1000 },
      })
    ).toThrow();
  });
});

describe('TranslateResponseSchema', () => {
  it('accepts word response with lemma', () => {
    expect(() =>
      TranslateResponseSchema.parse({
        translation: 'Ufer',
        lemma: 'bank',
        partOfSpeech: 'noun',
      })
    ).not.toThrow();
  });

  it('accepts phrase response without lemma', () => {
    expect(() =>
      TranslateResponseSchema.parse({ translation: 'den Löffel abgeben' })
    ).not.toThrow();
  });

  it('requires translation field', () => {
    expect(() => TranslateResponseSchema.parse({})).toThrow();
  });
});
