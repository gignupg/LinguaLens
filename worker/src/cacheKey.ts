import type { TranslateRequest } from './schema';

export async function buildCacheKey(
  req: TranslateRequest,
  promptVersion: string,
  model: string,
): Promise<string> {
  const canonical = JSON.stringify({
    sourceLang: req.sourceLang,
    targetLang: req.targetLang,
    captionWindow: req.captionWindow,
    hoveredCaptionIdx: req.hoveredCaptionIdx,
    hoveredSpan: req.hoveredSpan,
    mode: req.mode,
    promptVersion,
    model,
  });

  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `translate:${hex}`;
}
