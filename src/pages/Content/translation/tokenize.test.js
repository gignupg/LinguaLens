import { tokenize } from './tokenize';

describe('tokenize', () => {
  test('splits a simple English sentence preserving spaces and punctuation', () => {
    const result = tokenize('Hello, world!', 'en');
    const words = result.filter((t) => t.isWord).map((t) => t.token);
    expect(words).toEqual(['Hello', 'world']);
    // Reconstruction must match the input exactly.
    expect(result.map((t) => t.token).join('')).toBe('Hello, world!');
  });

  test('character offsets are correct', () => {
    const result = tokenize('bank river', 'en');
    const bank = result.find((t) => t.token === 'bank');
    expect(bank.startChar).toBe(0);
    expect(bank.endChar).toBe(4);
    const river = result.find((t) => t.token === 'river');
    expect(river.startChar).toBe(5);
    expect(river.endChar).toBe(10);
  });

  test('handles CJK: treats each morpheme as its own word token', () => {
    const result = tokenize('今日は良い天気です', 'ja');
    const words = result.filter((t) => t.isWord).map((t) => t.token);
    expect(words.length).toBeGreaterThan(1);
    expect(result.map((t) => t.token).join('')).toBe('今日は良い天気です');
  });

  test('handles German compound words and umlauts', () => {
    const result = tokenize('Ich möchte Flußufer sehen.', 'de');
    const words = result.filter((t) => t.isWord).map((t) => t.token);
    expect(words).toContain('möchte');
    expect(words).toContain('Flußufer');
  });

  test('empty string returns empty array', () => {
    expect(tokenize('', 'en')).toEqual([]);
  });

  test('contractions stay as single words where Intl.Segmenter groups them', () => {
    // Intl.Segmenter treats "don't" as one word-like segment in most locales.
    const result = tokenize("don't", 'en');
    const words = result.filter((t) => t.isWord);
    expect(words.length).toBeGreaterThanOrEqual(1);
    expect(result.map((t) => t.token).join('')).toBe("don't");
  });
});
