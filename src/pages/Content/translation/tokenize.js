/**
 * Split caption text into tokens preserving exact character offsets.
 * Uses Intl.Segmenter for locale-aware word boundaries (works for
 * space-delimited and CJK languages).
 *
 * @param {string} text
 * @param {string} locale - BCP-47 language tag (e.g. 'en', 'de', 'ja')
 * @returns {Array<{token: string, startChar: number, endChar: number, isWord: boolean}>}
 */
export function tokenize(text, locale = 'en') {
  if (!text) return [];

  const segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
  const tokens = [];
  for (const segment of segmenter.segment(text)) {
    tokens.push({
      token: segment.segment,
      startChar: segment.index,
      endChar: segment.index + segment.segment.length,
      isWord: Boolean(segment.isWordLike),
    });
  }
  return tokens;
}
