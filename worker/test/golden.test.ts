import { describe, expect, it } from 'vitest';
import cases from './golden/translations.json';

const WORKER_URL = process.env.GOLDEN_WORKER_URL;
const ORIGIN = process.env.GOLDEN_ORIGIN || 'chrome-extension://golden-test';

const runGolden = WORKER_URL ? describe : describe.skip;

runGolden('golden set', () => {
  for (const c of cases as Array<{
    name: string;
    sourceLang: string;
    targetLang: string;
    videoId: string;
    captionWindow: Array<{ idx: number; text: string }>;
    hoveredCaptionIdx: number;
    hoveredSpan: { startChar: number; endChar: number };
    mode: 'word' | 'phrase' | 'sentence';
    acceptableContains: string[];
    unacceptable: string[];
  }>) {
    it(`translates "${c.name}" in context`, async () => {
      const res = await fetch(`${WORKER_URL}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify(c),
      });
      expect(res.status).toBe(200);
      const json = (await res.json()) as { translation: string };
      const lower = json.translation.toLowerCase();
      for (const ok of c.acceptableContains) {
        if (lower.includes(ok.toLowerCase())) return;
      }
      throw new Error(
        `Expected translation to contain one of ${JSON.stringify(c.acceptableContains)}, got "${json.translation}"`,
      );
    }, 15_000);
  }
});
