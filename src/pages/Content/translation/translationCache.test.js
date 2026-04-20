import { TranslationCache } from './translationCache';

describe('TranslationCache', () => {
  test('put then get returns the same value', async () => {
    const cache = new TranslationCache({ schemaVersion: 'v1' });
    const key = { videoId: 'abc', captionIdx: 0, startChar: 0, endChar: 4, mode: 'word', targetLang: 'de' };
    const value = { translation: 'Hallo', model: 'gemma-4' };
    await cache.put(key, value);
    const result = await cache.get(key);
    expect(result).toEqual(value);
  });

  test('get returns undefined for miss', async () => {
    const cache = new TranslationCache({ schemaVersion: 'v1' });
    const result = await cache.get({
      videoId: 'nope', captionIdx: 0, startChar: 0, endChar: 1, mode: 'word', targetLang: 'de',
    });
    expect(result).toBeUndefined();
  });

  test('different modes produce different cache entries for same span', async () => {
    const cache = new TranslationCache({ schemaVersion: 'v1' });
    const base = { videoId: 'abc', captionIdx: 0, startChar: 0, endChar: 4, targetLang: 'de' };
    await cache.put({ ...base, mode: 'word' }, { translation: 'Ufer' });
    await cache.put({ ...base, mode: 'sentence' }, { translation: 'Das Ufer ist gefroren.' });
    expect((await cache.get({ ...base, mode: 'word' })).translation).toBe('Ufer');
    expect((await cache.get({ ...base, mode: 'sentence' })).translation).toBe('Das Ufer ist gefroren.');
  });

  test('different schemaVersion means a fresh DB (no cross-version reads)', async () => {
    const v1 = new TranslationCache({ schemaVersion: 'v1' });
    const key = { videoId: 'abc', captionIdx: 0, startChar: 0, endChar: 4, mode: 'word', targetLang: 'de' };
    await v1.put(key, { translation: 'Ufer' });

    const v2 = new TranslationCache({ schemaVersion: 'v2' });
    expect(await v2.get(key)).toBeUndefined();
  });
});
