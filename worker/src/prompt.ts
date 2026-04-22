import type { TranslateRequest } from './schema';

export const PROMPT_VERSION = 'v2';

const SYSTEM_PROMPT = `Translate the marked span (between <<< >>>) from source to target language. Use the surrounding caption context to disambiguate meaning. Respond ONLY with JSON: {"translation":string,"lemma"?:string,"partOfSpeech"?:string,"senseNote"?:string,"explanation"?:string}. Keep senseNote/explanation brief; omit when trivially unambiguous.`;

export function buildPrompt(req: TranslateRequest): { system: string; user: string } {
  const hovered = req.captionWindow.find((c) => c.idx === req.hoveredCaptionIdx);
  if (!hovered) throw new Error('hoveredCaptionIdx not in captionWindow');

  const marked =
    hovered.text.slice(0, req.hoveredSpan.startChar) +
    '<<<' +
    hovered.text.slice(req.hoveredSpan.startChar, req.hoveredSpan.endChar) +
    '>>>' +
    hovered.text.slice(req.hoveredSpan.endChar);

  const windowLines = req.captionWindow
    .map((c) => `[${c.idx}] ${c.idx === req.hoveredCaptionIdx ? marked : c.text}`)
    .join('\n');

  const spanText = hovered.text.slice(req.hoveredSpan.startChar, req.hoveredSpan.endChar);

  const user = `Context:
${windowLines}

Span: "${spanText}" (${req.sourceLang}→${req.targetLang}, mode: ${req.mode})`;

  return { system: SYSTEM_PROMPT, user };
}
