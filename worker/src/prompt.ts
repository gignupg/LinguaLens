import type { TranslateRequest } from './schema';

export const PROMPT_VERSION = 'v1';

const SYSTEM_PROMPT = `You are a high-quality translator for a language-learning tool.
Translate the MARKED span from the source language to the target language.

Hard rules:
- Translate the marked span AS USED in the surrounding captions, not its
  dictionary-default meaning. Always disambiguate polysemy from context.
- If the marked span is a fixed expression or idiom, translate idiomatically
  and populate senseNote with a short note on why this sense fits.
- Respond ONLY with JSON matching the provided schema. No prose outside JSON.
- Omit explanation and senseNote when the translation is trivially unambiguous.`;

export function buildPrompt(req: TranslateRequest): { system: string; user: string } {
  const hovered = req.captionWindow.find((c) => c.idx === req.hoveredCaptionIdx);
  if (!hovered) throw new Error('hoveredCaptionIdx not in captionWindow'); // schema guards this

  const marked =
    hovered.text.slice(0, req.hoveredSpan.startChar) +
    '<<<' +
    hovered.text.slice(req.hoveredSpan.startChar, req.hoveredSpan.endChar) +
    '>>>' +
    hovered.text.slice(req.hoveredSpan.endChar);

  const windowLines = req.captionWindow
    .map((c) => (c.idx === req.hoveredCaptionIdx ? `[${c.idx}] ${marked}` : `[${c.idx}] ${c.text}`))
    .join('\n');

  const spanText = hovered.text.slice(req.hoveredSpan.startChar, req.hoveredSpan.endChar);

  const user = `Surrounding captions (previous to next):
${windowLines}

Marked span: "${spanText}" (caption ${req.hoveredCaptionIdx}, chars ${req.hoveredSpan.startChar}–${req.hoveredSpan.endChar})
Mode: ${req.mode}
Source language: ${req.sourceLang}
Target language: ${req.targetLang}`;

  return { system: SYSTEM_PROMPT, user };
}
