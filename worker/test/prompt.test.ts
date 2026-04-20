import { describe, expect, it } from 'vitest';
import { buildPrompt, PROMPT_VERSION } from '../src/prompt';
import type { TranslateRequest } from '../src/schema';

const req: TranslateRequest = {
  sourceLang: 'en',
  targetLang: 'de',
  videoId: 'v1',
  captionWindow: [
    { idx: 11, text: 'He ran down the street.' },
    { idx: 12, text: 'He ran down the bank.' },
    { idx: 13, text: 'The river was freezing that morning.' },
  ],
  hoveredCaptionIdx: 12,
  hoveredSpan: { startChar: 16, endChar: 20 },
  mode: 'word',
};

describe('buildPrompt', () => {
  it('marks the hovered span inline with <<< >>> delimiters', () => {
    const { user } = buildPrompt(req);
    expect(user).toContain('He ran down the <<<bank>>>.');
  });

  it('includes all captions in the window with their idx', () => {
    const { user } = buildPrompt(req);
    expect(user).toContain('[11]');
    expect(user).toContain('[12]');
    expect(user).toContain('[13]');
  });

  it('states source and target languages explicitly', () => {
    const { user } = buildPrompt(req);
    expect(user).toMatch(/en/i);
    expect(user).toMatch(/de/i);
  });

  it('includes mode in the prompt', () => {
    const { user } = buildPrompt(req);
    expect(user).toMatch(/word/);
  });

  it('system prompt states the context-aware quality rule', () => {
    const { system } = buildPrompt(req);
    expect(system.toLowerCase()).toContain('context');
    expect(system.toLowerCase()).toContain('disambiguate');
  });

  it('exports a PROMPT_VERSION', () => {
    expect(PROMPT_VERSION).toMatch(/^v\d+$/);
  });
});
