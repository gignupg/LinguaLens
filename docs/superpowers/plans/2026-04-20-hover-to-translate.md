# LinguaLens Hover-to-Translate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship hover-to-translate MVP — learner hovers a word or selects a phrase in the YouTube caption overlay and gets a contextually-correct translation in their native language, powered by a Cloudflare Worker that calls Gemma 4 on Workers AI with a surrounding-caption context window.

**Architecture:** Extension content script tokenizes captions into span-wrapped words, detects hover-intent, and calls a Cloudflare Worker at `/translate`. The Worker builds a context-aware prompt (current caption ± 4 neighbors, hovered span marked), calls `@cf/google/gemma-4-26b-a4b-it` with JSON-mode output, caches in KV, and returns structured JSON. Client caches responses in IndexedDB (schema-versioned).

**Tech Stack:** React 17, MUI v4, Webpack 5, Chrome MV3. Worker: Cloudflare Workers + Workers AI (`@cf/google/gemma-4-26b-a4b-it`), TypeScript, Wrangler, Miniflare+Vitest for tests. Client tests: Jest + jest-environment-jsdom + fake-indexeddb.

**Spec:** `docs/superpowers/specs/2026-04-20-hover-to-translate-design.md`

---

## File Map

| Action | Path | Responsibility |
|---|---|---|
| Create | `jest.config.js` | Client test runner config |
| Modify | `package.json` | Add test deps, `test` script, `CACHE_SCHEMA_VERSION` + `WORKER_URL` envs used by webpack |
| Modify | `webpack.config.js` | `DefinePlugin` for `WORKER_URL` and `CACHE_SCHEMA_VERSION` |
| Modify | `src/manifest.json` | `host_permissions` for Worker URL |
| Create | `src/pages/Content/translation/tokenize.js` | Segment caption text into word/non-word spans |
| Create | `src/pages/Content/translation/tokenize.test.js` | Tokenizer unit tests |
| Create | `src/pages/Content/translation/translationCache.js` | IndexedDB wrapper, schema-versioned DB name |
| Create | `src/pages/Content/translation/translationCache.test.js` | Cache unit tests |
| Create | `src/pages/Content/translation/translationClient.js` | Hover-intent + request + cancel + pre-fetch orchestration |
| Create | `src/pages/Content/translation/translationClient.test.js` | Client orchestration tests |
| Create | `src/pages/Content/translation/TokenizedSubtitle.jsx` | Replaces `dangerouslySetInnerHTML`; renders word spans with handlers |
| Create | `src/pages/Content/translation/HoverTooltip.jsx` | Floating card with 3-tier content |
| Modify | `src/pages/Content/subtitles/Subtitles.jsx` | Use `TokenizedSubtitle`; wire `videoId` + `targetLang` props; trigger sentence pre-fetch on caption change |
| Modify | `src/pages/Content/Content.jsx` | Extract `videoId` from URL; read `targetLang` from storage; pass down |
| Modify | `src/pages/Popup/Popup.jsx` | Target-language `<select>` |
| Create | `worker/package.json` | Worker project deps |
| Create | `worker/wrangler.toml` | Worker config: AI binding, KV bindings, env vars (staging + prod) |
| Create | `worker/tsconfig.json` | TS config for Worker |
| Create | `worker/vitest.config.ts` | Vitest + Miniflare environment |
| Create | `worker/src/index.ts` | Fetch handler, CORS, routing |
| Create | `worker/src/schema.ts` | Zod request/response schemas |
| Create | `worker/src/prompt.ts` | Prompt builder, `PROMPT_VERSION` constant |
| Create | `worker/src/translate.ts` | `/translate` handler: cache → AI → cache write |
| Create | `worker/src/rateLimit.ts` | Per-IP token-bucket KV rate limiter |
| Create | `worker/src/budget.ts` | Daily token budget guard |
| Create | `worker/src/cacheKey.ts` | Stable hash of request for KV cache key |
| Create | `worker/test/schema.test.ts` | Schema validation tests |
| Create | `worker/test/prompt.test.ts` | Prompt snapshot tests |
| Create | `worker/test/cacheKey.test.ts` | Key stability tests |
| Create | `worker/test/rateLimit.test.ts` | Rate limit enforcement tests |
| Create | `worker/test/integration.test.ts` | End-to-end `/translate` via Miniflare |
| Create | `worker/test/golden/translations.json` | Manually curated quality golden set (seed with 10 cases, expand later) |
| Create | `worker/test/golden.test.ts` | Runs golden set against deployed Worker |

---

## Task 1: Install Jest + fake-indexeddb for client tests

**Files:**
- Create: `jest.config.js`
- Modify: `package.json`
- Create: `src/pages/Content/translation/.gitkeep`

- [ ] **Step 1: Install test deps**

Run from repo root:

```bash
cd /Users/linuskomnick/Developer/LinguaLens
npm install --save-dev jest@29 jest-environment-jsdom@29 babel-jest@29 fake-indexeddb@5 @testing-library/react@12 @testing-library/jest-dom@6
```

Expected: packages install, no errors. (React 17 pairs with testing-library/react v12.)

- [ ] **Step 2: Create `jest.config.js` in repo root**

```js
module.exports = {
  testEnvironment: 'jsdom',
  testMatch: ['<rootDir>/src/**/*.test.{js,jsx,ts,tsx}'],
  transform: {
    '^.+\\.(js|jsx|ts|tsx)$': 'babel-jest',
  },
  setupFiles: ['fake-indexeddb/auto'],
  setupFilesAfterEach: [],
  moduleNameMapper: {
    '\\.(css|scss)$': '<rootDir>/jest.styleMock.js',
  },
};
```

- [ ] **Step 3: Create `jest.styleMock.js` in repo root**

```js
module.exports = {};
```

- [ ] **Step 4: Add test script to `package.json`**

In `package.json`, under `"scripts"`, add the `test` entry so the block becomes:

```json
"scripts": {
  "build": "node utils/build.js",
  "start": "node utils/webserver.js",
  "prettier": "prettier --write '**/*.{js,jsx,css,html}'",
  "test": "jest"
},
```

- [ ] **Step 5: Create the translation module directory**

```bash
mkdir -p src/pages/Content/translation
touch src/pages/Content/translation/.gitkeep
```

- [ ] **Step 6: Smoke-test Jest**

Create `src/pages/Content/translation/smoke.test.js`:

```js
test('jest runs', () => {
  expect(1 + 1).toBe(2);
});
```

Run: `npm test -- --testPathPattern=smoke`
Expected: 1 test passes.

Delete the smoke file: `rm src/pages/Content/translation/smoke.test.js`

- [ ] **Step 7: Commit**

```bash
git add jest.config.js jest.styleMock.js package.json package-lock.json src/pages/Content/translation/.gitkeep
git commit -m "build: add jest + fake-indexeddb for client tests"
```

---

## Task 2: Tokenizer

**Files:**
- Create: `src/pages/Content/translation/tokenize.js`
- Create: `src/pages/Content/translation/tokenize.test.js`

Caption text arrives as a string. The tokenizer must produce an array of `{token, startChar, endChar, isWord}` objects that reconstruct the original string exactly. Word-vs-non-word classification uses `Intl.Segmenter` with `granularity: 'word'` so CJK and space-delimited languages are handled uniformly.

- [ ] **Step 1: Write the failing tests**

Create `src/pages/Content/translation/tokenize.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --testPathPattern=tokenize`
Expected: all tests fail with "Cannot find module './tokenize'".

- [ ] **Step 3: Implement `tokenize.js`**

Create `src/pages/Content/translation/tokenize.js`:

```js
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
```

- [ ] **Step 4: Run tests**

Run: `npm test -- --testPathPattern=tokenize`
Expected: all tokenize tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/pages/Content/translation/tokenize.js src/pages/Content/translation/tokenize.test.js
git commit -m "feat(translation): add Intl.Segmenter-based tokenizer"
```

---

## Task 3: IndexedDB translation cache

**Files:**
- Create: `src/pages/Content/translation/translationCache.js`
- Create: `src/pages/Content/translation/translationCache.test.js`

Schema-versioned DB name: on version bump (when Worker `PROMPT_VERSION` or `MODEL_BINDING` changes), the old DB is orphaned and a fresh one is created, guaranteeing no stale entries leak.

- [ ] **Step 1: Write the failing tests**

Create `src/pages/Content/translation/translationCache.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --testPathPattern=translationCache`
Expected: all fail with "Cannot find module './translationCache'".

- [ ] **Step 3: Implement the cache**

Create `src/pages/Content/translation/translationCache.js`:

```js
const STORE_NAME = 'translations';

function buildKey({ videoId, captionIdx, startChar, endChar, mode, targetLang }) {
  return `${videoId}::${captionIdx}::${startChar}-${endChar}::${mode}::${targetLang}`;
}

export class TranslationCache {
  constructor({ schemaVersion }) {
    if (!schemaVersion) throw new Error('TranslationCache requires a schemaVersion');
    this.dbName = `lingualens-cache-${schemaVersion}`;
    this._dbPromise = null;
  }

  _openDb() {
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this._dbPromise;
  }

  async get(key) {
    const db = await this._openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(buildKey(key));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async put(key, value) {
    const db = await this._openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(value, buildKey(key));
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- --testPathPattern=translationCache`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/pages/Content/translation/translationCache.js src/pages/Content/translation/translationCache.test.js
git commit -m "feat(translation): schema-versioned IndexedDB cache"
```

---

## Task 4: Worker scaffold (wrangler + TypeScript + Vitest)

**Files:**
- Create: `worker/package.json`
- Create: `worker/tsconfig.json`
- Create: `worker/wrangler.toml`
- Create: `worker/vitest.config.ts`
- Create: `worker/src/index.ts`
- Create: `worker/test/smoke.test.ts`

- [ ] **Step 1: Initialize Worker project**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
mkdir -p worker/src worker/test
```

- [ ] **Step 2: Create `worker/package.json`**

```json
{
  "name": "lingua-lens-worker",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "wrangler dev",
    "deploy": "wrangler deploy",
    "deploy:staging": "wrangler deploy --env staging",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "devDependencies": {
    "@cloudflare/workers-types": "^4.20260101.0",
    "typescript": "^5.4.0",
    "vitest": "^1.6.0",
    "@cloudflare/vitest-pool-workers": "^0.4.0",
    "wrangler": "^3.60.0",
    "zod": "^3.23.0"
  },
  "dependencies": {
    "zod": "^3.23.0"
  }
}
```

- [ ] **Step 3: Create `worker/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "Bundler",
    "strict": true,
    "lib": ["ES2022"],
    "types": ["@cloudflare/workers-types"],
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noImplicitAny": true,
    "forceConsistentCasingInFileNames": true,
    "isolatedModules": true
  },
  "include": ["src/**/*.ts", "test/**/*.ts"]
}
```

- [ ] **Step 4: Create `worker/wrangler.toml`**

```toml
name = "lingua-lens-worker"
main = "src/index.ts"
compatibility_date = "2026-04-01"

[ai]
binding = "AI"

[[kv_namespaces]]
binding = "TRANSLATION_CACHE"
id = "PLACEHOLDER_BIND_IN_STEP_6"

[[kv_namespaces]]
binding = "RATE_LIMIT"
id = "PLACEHOLDER_BIND_IN_STEP_6"

[[kv_namespaces]]
binding = "BUDGET"
id = "PLACEHOLDER_BIND_IN_STEP_6"

[vars]
MODEL_BINDING = "@cf/google/gemma-4-26b-a4b-it"
PROMPT_VERSION = "v1"
RATE_LIMIT_PER_MIN = "60"
DAILY_TOKEN_BUDGET = "5000000"
ALLOWED_ORIGINS = ""

[env.staging]
name = "lingua-lens-worker-staging"
[env.staging.vars]
MODEL_BINDING = "@cf/google/gemma-4-26b-a4b-it"
PROMPT_VERSION = "v1"
RATE_LIMIT_PER_MIN = "60"
DAILY_TOKEN_BUDGET = "1000000"
ALLOWED_ORIGINS = ""
```

The `PLACEHOLDER_BIND_IN_STEP_6` values get replaced when we run `wrangler kv namespace create ...` in Task 11. For now Vitest uses Miniflare with ephemeral KV so tests don't need real IDs.

- [ ] **Step 5: Create `worker/vitest.config.ts`**

```ts
import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: './wrangler.toml' },
        miniflare: {
          kvNamespaces: ['TRANSLATION_CACHE', 'RATE_LIMIT', 'BUDGET'],
        },
      },
    },
  },
});
```

- [ ] **Step 6: Create placeholder `worker/src/index.ts`**

```ts
export interface Env {
  AI: Ai;
  TRANSLATION_CACHE: KVNamespace;
  RATE_LIMIT: KVNamespace;
  BUDGET: KVNamespace;
  MODEL_BINDING: string;
  PROMPT_VERSION: string;
  RATE_LIMIT_PER_MIN: string;
  DAILY_TOKEN_BUDGET: string;
  ALLOWED_ORIGINS: string;
}

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    return new Response('lingua-lens-worker', { status: 200 });
  },
};
```

- [ ] **Step 7: Create smoke test `worker/test/smoke.test.ts`**

```ts
import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

describe('worker smoke', () => {
  it('returns 200 on GET /', async () => {
    const res = await SELF.fetch('https://example.com/');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('lingua-lens-worker');
  });
});
```

- [ ] **Step 8: Install deps and run**

```bash
cd worker && npm install
```

Expected: deps install.

```bash
npm test
```

Expected: 1 test passes.

- [ ] **Step 9: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/
git commit -m "build(worker): scaffold Cloudflare Worker with wrangler + vitest"
```

---

## Task 5: Request/response schema

**Files:**
- Create: `worker/src/schema.ts`
- Create: `worker/test/schema.test.ts`

- [ ] **Step 1: Write failing tests**

Create `worker/test/schema.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests, confirm they fail**

```bash
cd worker && npm test
```

Expected: failures — cannot find module `../src/schema`.

- [ ] **Step 3: Implement `worker/src/schema.ts`**

```ts
import { z } from 'zod';

export const TranslateModeSchema = z.enum(['word', 'phrase', 'sentence']);

export const CaptionSchema = z.object({
  idx: z.number().int().nonnegative(),
  text: z.string().min(1),
});

export const HoveredSpanSchema = z
  .object({
    startChar: z.number().int().nonnegative(),
    endChar: z.number().int().positive(),
  })
  .refine((s) => s.endChar > s.startChar, {
    message: 'endChar must be greater than startChar',
  });

export const TranslateRequestSchema = z
  .object({
    sourceLang: z.string().min(2),
    targetLang: z.string().min(2),
    videoId: z.string().min(1),
    captionWindow: z.array(CaptionSchema).min(1),
    hoveredCaptionIdx: z.number().int().nonnegative(),
    hoveredSpan: HoveredSpanSchema,
    mode: TranslateModeSchema,
  })
  .superRefine((req, ctx) => {
    const hovered = req.captionWindow.find((c) => c.idx === req.hoveredCaptionIdx);
    if (!hovered) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['hoveredCaptionIdx'],
        message: 'hoveredCaptionIdx not present in captionWindow',
      });
      return;
    }
    if (req.hoveredSpan.endChar > hovered.text.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['hoveredSpan', 'endChar'],
        message: 'hoveredSpan extends beyond the hovered caption text',
      });
    }
  });

export type TranslateRequest = z.infer<typeof TranslateRequestSchema>;

export const TranslateResponseSchema = z.object({
  translation: z.string().min(1),
  lemma: z.string().optional(),
  partOfSpeech: z.string().optional(),
  explanation: z.string().optional(),
  senseNote: z.string().optional(),
  model: z.string().optional(),
  promptVersion: z.string().optional(),
  cached: z.boolean().optional(),
});

export type TranslateResponse = z.infer<typeof TranslateResponseSchema>;
```

- [ ] **Step 4: Run tests**

```bash
cd worker && npm test
```

Expected: all schema tests pass, smoke still passes.

- [ ] **Step 5: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/src/schema.ts worker/test/schema.test.ts
git commit -m "feat(worker): zod request/response schemas"
```

---

## Task 6: Prompt builder

**Files:**
- Create: `worker/src/prompt.ts`
- Create: `worker/test/prompt.test.ts`

The prompt builder takes a parsed request and returns `{system, user, responseSchema}`. `PROMPT_VERSION` is exported so callers can include it in cache keys and responses.

- [ ] **Step 1: Write failing tests**

Create `worker/test/prompt.test.ts`:

```ts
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
  hoveredSpan: { startChar: 15, endChar: 19 },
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
```

- [ ] **Step 2: Run tests, confirm failures**

```bash
cd worker && npm test -- prompt
```

Expected: failures (module not found).

- [ ] **Step 3: Implement `worker/src/prompt.ts`**

```ts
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
```

- [ ] **Step 4: Run tests**

```bash
cd worker && npm test -- prompt
```

Expected: all prompt tests pass.

- [ ] **Step 5: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/src/prompt.ts worker/test/prompt.test.ts
git commit -m "feat(worker): context-aware prompt builder v1"
```

---

## Task 7: Cache key hashing

**Files:**
- Create: `worker/src/cacheKey.ts`
- Create: `worker/test/cacheKey.test.ts`

KV cache key is a hash of everything that affects the model output: sourceLang, targetLang, captionWindow contents, hoveredSpan, mode, promptVersion, model.

- [ ] **Step 1: Write failing tests**

Create `worker/test/cacheKey.test.ts`:

```ts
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
```

Note the last case: the KV cache key deliberately excludes `videoId` — the same caption text hovered the same way should reuse the translation across videos, giving cross-user dedupe on popular content.

- [ ] **Step 2: Run tests, confirm failures**

```bash
cd worker && npm test -- cacheKey
```

- [ ] **Step 3: Implement `worker/src/cacheKey.ts`**

```ts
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
```

- [ ] **Step 4: Run tests**

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/src/cacheKey.ts worker/test/cacheKey.test.ts
git commit -m "feat(worker): stable SHA-256 cache key excluding videoId"
```

---

## Task 8: Rate limiter

**Files:**
- Create: `worker/src/rateLimit.ts`
- Create: `worker/test/rateLimit.test.ts`

Simple fixed-window counter in KV: key = `rl:<ip>:<minute>`, expires after 90s. Atomic increment via read-modify-write is fine here since KV is eventually consistent but the worst case (a burst across replicas) only lets a handful of extra requests through — acceptable for abuse protection.

- [ ] **Step 1: Write failing tests**

Create `worker/test/rateLimit.test.ts`:

```ts
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { checkRateLimit } from '../src/rateLimit';

describe('rateLimit', () => {
  it('allows under the limit', async () => {
    for (let i = 0; i < 5; i++) {
      const result = await checkRateLimit(env.RATE_LIMIT, '1.2.3.4', 10);
      expect(result.allowed).toBe(true);
    }
  });

  it('blocks once the limit is reached', async () => {
    const ip = '5.6.7.8';
    for (let i = 0; i < 3; i++) {
      const result = await checkRateLimit(env.RATE_LIMIT, ip, 3);
      expect(result.allowed).toBe(true);
    }
    const blocked = await checkRateLimit(env.RATE_LIMIT, ip, 3);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it('isolates per-IP counters', async () => {
    for (let i = 0; i < 3; i++) {
      await checkRateLimit(env.RATE_LIMIT, '9.9.9.9', 3);
    }
    const other = await checkRateLimit(env.RATE_LIMIT, '1.1.1.1', 3);
    expect(other.allowed).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests, confirm failures**

```bash
cd worker && npm test -- rateLimit
```

- [ ] **Step 3: Implement `worker/src/rateLimit.ts`**

```ts
export type RateLimitResult =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSec: number };

/**
 * Per-IP fixed-window rate limiter backed by KV.
 * Window: 1 minute. Counter key: rl:<ip>:<minuteEpoch>.
 */
export async function checkRateLimit(
  kv: KVNamespace,
  ip: string,
  perMinuteLimit: number,
): Promise<RateLimitResult> {
  const nowMs = Date.now();
  const minuteEpoch = Math.floor(nowMs / 60_000);
  const key = `rl:${ip}:${minuteEpoch}`;

  const currentRaw = await kv.get(key);
  const current = currentRaw ? parseInt(currentRaw, 10) : 0;

  if (current >= perMinuteLimit) {
    const nextWindowMs = (minuteEpoch + 1) * 60_000;
    const retryAfterSec = Math.max(1, Math.ceil((nextWindowMs - nowMs) / 1000));
    return { allowed: false, retryAfterSec };
  }

  await kv.put(key, String(current + 1), { expirationTtl: 90 });
  return { allowed: true, remaining: perMinuteLimit - current - 1 };
}
```

- [ ] **Step 4: Run tests**

Expected: pass.

- [ ] **Step 5: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/src/rateLimit.ts worker/test/rateLimit.test.ts
git commit -m "feat(worker): per-IP rate limiter"
```

---

## Task 9: Daily token budget

**Files:**
- Create: `worker/src/budget.ts`
- Create: `worker/test/budget.test.ts`

Tracks total tokens spent in a UTC day. Counter key: `budget:<YYYY-MM-DD>`. Tokens are added post-response (we only know them after the AI call). A request is allowed if the pre-call counter is under the budget.

- [ ] **Step 1: Write failing tests**

Create `worker/test/budget.test.ts`:

```ts
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { isBudgetExhausted, addTokensUsed } from '../src/budget';

describe('budget', () => {
  it('starts un-exhausted', async () => {
    const exhausted = await isBudgetExhausted(env.BUDGET, 1000);
    expect(exhausted).toBe(false);
  });

  it('reports exhausted once budget is hit', async () => {
    await addTokensUsed(env.BUDGET, 1000);
    const exhausted = await isBudgetExhausted(env.BUDGET, 500);
    expect(exhausted).toBe(true);
  });

  it('accumulates across calls within the same day', async () => {
    await addTokensUsed(env.BUDGET, 100);
    await addTokensUsed(env.BUDGET, 200);
    const exhausted = await isBudgetExhausted(env.BUDGET, 250);
    expect(exhausted).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests, confirm failure**

```bash
cd worker && npm test -- budget
```

- [ ] **Step 3: Implement `worker/src/budget.ts`**

```ts
function dayKey(): string {
  const d = new Date();
  const iso = d.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
  return `budget:${iso}`;
}

export async function isBudgetExhausted(kv: KVNamespace, dailyBudget: number): Promise<boolean> {
  const raw = await kv.get(dayKey());
  const used = raw ? parseInt(raw, 10) : 0;
  return used >= dailyBudget;
}

export async function addTokensUsed(kv: KVNamespace, tokens: number): Promise<void> {
  const key = dayKey();
  const raw = await kv.get(key);
  const used = raw ? parseInt(raw, 10) : 0;
  // 36h TTL so the counter is still readable shortly after midnight for debugging.
  await kv.put(key, String(used + tokens), { expirationTtl: 60 * 60 * 36 });
}
```

- [ ] **Step 4: Run tests**

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/src/budget.ts worker/test/budget.test.ts
git commit -m "feat(worker): daily token budget guard"
```

---

## Task 10: `/translate` handler

**Files:**
- Create: `worker/src/translate.ts`
- Modify: `worker/src/index.ts`
- Create: `worker/test/integration.test.ts`

Ties the pieces together: CORS check → rate limit → budget check → schema validate → cache hit → AI call → cache write → budget add → response.

- [ ] **Step 1: Write failing integration tests**

Create `worker/test/integration.test.ts`:

```ts
import { SELF, env, fetchMock } from 'cloudflare:test';
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const VALID_ORIGIN = 'chrome-extension://test-extension-id';

beforeAll(() => {
  env.ALLOWED_ORIGINS = VALID_ORIGIN;
  env.RATE_LIMIT_PER_MIN = '60';
  env.DAILY_TOKEN_BUDGET = '1000000';
  env.MODEL_BINDING = '@cf/google/gemma-4-26b-a4b-it';
  env.PROMPT_VERSION = 'v1';
});

afterEach(() => {
  vi.restoreAllMocks();
});

function mockAiSuccess(payload: unknown) {
  // @ts-expect-error — env.AI is provided by Miniflare; we stub its run method
  env.AI.run = vi.fn().mockResolvedValue({ response: JSON.stringify(payload) });
}

function validBody() {
  return {
    sourceLang: 'en',
    targetLang: 'de',
    videoId: 'v1',
    captionWindow: [
      { idx: 11, text: 'He walked through the park.' },
      { idx: 12, text: 'He sat on the bank.' },
      { idx: 13, text: 'The river flowed slowly.' },
    ],
    hoveredCaptionIdx: 12,
    hoveredSpan: { startChar: 14, endChar: 18 },
    mode: 'word',
  };
}

describe('POST /translate', () => {
  it('rejects disallowed origin with 403', async () => {
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'POST',
      headers: { Origin: 'https://evil.com', 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody()),
    });
    expect(res.status).toBe(403);
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'POST',
      headers: { Origin: VALID_ORIGIN, 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    expect(res.status).toBe(400);
  });

  it('rejects schema-invalid body with 400', async () => {
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'POST',
      headers: { Origin: VALID_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...validBody(), mode: 'paragraph' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns structured JSON on happy path', async () => {
    mockAiSuccess({ translation: 'Ufer', lemma: 'bank', partOfSpeech: 'noun' });
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'POST',
      headers: { Origin: VALID_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody()),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.translation).toBe('Ufer');
    expect(json.model).toBe('@cf/google/gemma-4-26b-a4b-it');
    expect(json.promptVersion).toBe('v1');
    expect(json.cached).toBe(false);
  });

  it('returns cached=true on second identical request', async () => {
    mockAiSuccess({ translation: 'Ufer' });
    const body = JSON.stringify(validBody());
    const headers = { Origin: VALID_ORIGIN, 'Content-Type': 'application/json' };

    const a = await SELF.fetch('https://example.com/translate', { method: 'POST', headers, body });
    expect(((await a.json()) as any).cached).toBe(false);

    const b = await SELF.fetch('https://example.com/translate', { method: 'POST', headers, body });
    expect(((await b.json()) as any).cached).toBe(true);
  });

  it('handles OPTIONS preflight', async () => {
    const res = await SELF.fetch('https://example.com/translate', {
      method: 'OPTIONS',
      headers: { Origin: VALID_ORIGIN },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(VALID_ORIGIN);
  });
});
```

- [ ] **Step 2: Run tests, confirm they fail**

```bash
cd worker && npm test -- integration
```

- [ ] **Step 3: Create `worker/src/translate.ts`**

```ts
import { TranslateRequestSchema, TranslateResponseSchema } from './schema';
import { buildPrompt, PROMPT_VERSION } from './prompt';
import { buildCacheKey } from './cacheKey';
import { checkRateLimit } from './rateLimit';
import { isBudgetExhausted, addTokensUsed } from './budget';
import type { Env } from './index';

export async function handleTranslate(request: Request, env: Env): Promise<Response> {
  const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
  const rl = await checkRateLimit(env.RATE_LIMIT, clientIp, parseInt(env.RATE_LIMIT_PER_MIN, 10));
  if (!rl.allowed) {
    return json({ error: 'rate_limited', retryAfterSec: rl.retryAfterSec }, 429);
  }

  if (await isBudgetExhausted(env.BUDGET, parseInt(env.DAILY_TOKEN_BUDGET, 10))) {
    return json({ error: 'daily_budget_exhausted', retryAfterSec: 60 * 60 }, 429);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const parsed = TranslateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: 'invalid_request', details: parsed.error.flatten() }, 400);
  }
  const req = parsed.data;

  const cacheKey = await buildCacheKey(req, PROMPT_VERSION, env.MODEL_BINDING);
  const cached = await env.TRANSLATION_CACHE.get(cacheKey, 'json');
  if (cached) {
    return json({ ...cached, cached: true });
  }

  const { system, user } = buildPrompt(req);

  let raw: string;
  try {
    const aiRes = (await env.AI.run(env.MODEL_BINDING as keyof AiModels, {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_object' },
    } as never)) as { response?: string };
    raw = aiRes.response ?? '';
  } catch (err) {
    console.error('AI call failed', err);
    return json({ error: 'upstream_failed' }, 502);
  }

  let parsedResp: unknown;
  try {
    parsedResp = JSON.parse(raw);
  } catch {
    return json({ error: 'upstream_bad_json' }, 502);
  }

  const respCheck = TranslateResponseSchema.safeParse(parsedResp);
  if (!respCheck.success) {
    return json({ error: 'upstream_bad_shape' }, 502);
  }

  const result = {
    ...respCheck.data,
    model: env.MODEL_BINDING,
    promptVersion: PROMPT_VERSION,
  };

  await env.TRANSLATION_CACHE.put(cacheKey, JSON.stringify(result), {
    expirationTtl: 60 * 60 * 24 * 30,
  });

  // Rough token accounting: 4 chars ≈ 1 token. Good enough for budgeting.
  const promptChars = system.length + user.length;
  const responseChars = raw.length;
  await addTokensUsed(env.BUDGET, Math.ceil((promptChars + responseChars) / 4));

  return json({ ...result, cached: false });
}

function json(obj: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}
```

- [ ] **Step 4: Update `worker/src/index.ts`**

Replace its contents:

```ts
import { handleTranslate } from './translate';

export interface Env {
  AI: Ai;
  TRANSLATION_CACHE: KVNamespace;
  RATE_LIMIT: KVNamespace;
  BUDGET: KVNamespace;
  MODEL_BINDING: string;
  PROMPT_VERSION: string;
  RATE_LIMIT_PER_MIN: string;
  DAILY_TOKEN_BUDGET: string;
  ALLOWED_ORIGINS: string;
}

function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  if (origin && allowed.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    };
  }
  return {};
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);

    if (origin && !allowed.includes(origin)) {
      return new Response('Forbidden', { status: 403 });
    }

    const cors = corsHeaders(origin, allowed);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/translate' && request.method === 'POST') {
      const res = await handleTranslate(request, env);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    }

    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response('lingua-lens-worker', { status: 200, headers: cors });
    }

    return new Response('Not Found', { status: 404, headers: cors });
  },
};
```

- [ ] **Step 5: Update smoke test to use `/health`**

Edit `worker/test/smoke.test.ts`:

```ts
import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

describe('worker smoke', () => {
  it('returns 200 on GET /health', async () => {
    const res = await SELF.fetch('https://example.com/health');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('lingua-lens-worker');
  });
});
```

- [ ] **Step 6: Run all Worker tests**

```bash
cd worker && npm test
```

Expected: schema, prompt, cacheKey, rateLimit, budget, smoke, integration — all pass.

- [ ] **Step 7: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/src/translate.ts worker/src/index.ts worker/test/integration.test.ts worker/test/smoke.test.ts
git commit -m "feat(worker): /translate handler wiring cache + AI + budget + CORS"
```

---

## Task 11: Wrangler deployment setup

**Files:**
- Modify: `worker/wrangler.toml` (KV namespace IDs)
- Create: `worker/README.md`

This task requires user interaction with `wrangler login`. Surface that in the README; the rest of the commands can run after auth.

- [ ] **Step 1: Ask user to authenticate wrangler**

Tell the user:

> Please run `! wrangler login` in the terminal to authenticate the Cloudflare CLI. Once done, reply "authed" and I'll create the KV namespaces.

Wait for confirmation.

- [ ] **Step 2: Create KV namespaces (staging)**

```bash
cd worker
npx wrangler kv namespace create TRANSLATION_CACHE --env staging
npx wrangler kv namespace create RATE_LIMIT --env staging
npx wrangler kv namespace create BUDGET --env staging
```

Each command prints an `id = "..."` line. Copy each ID.

- [ ] **Step 3: Create KV namespaces (prod)**

```bash
npx wrangler kv namespace create TRANSLATION_CACHE
npx wrangler kv namespace create RATE_LIMIT
npx wrangler kv namespace create BUDGET
```

- [ ] **Step 4: Paste IDs into `worker/wrangler.toml`**

Replace the `PLACEHOLDER_BIND_IN_STEP_6` strings with the prod IDs. Add a `[[env.staging.kv_namespaces]]` block per binding with the staging IDs:

```toml
# (existing top-level bindings use prod IDs here)

[[env.staging.kv_namespaces]]
binding = "TRANSLATION_CACHE"
id = "<staging TRANSLATION_CACHE id>"

[[env.staging.kv_namespaces]]
binding = "RATE_LIMIT"
id = "<staging RATE_LIMIT id>"

[[env.staging.kv_namespaces]]
binding = "BUDGET"
id = "<staging BUDGET id>"

[env.staging.ai]
binding = "AI"
```

- [ ] **Step 5: Deploy staging**

```bash
cd worker && npx wrangler deploy --env staging
```

Expected: prints the deployed URL. Note it; we'll use it as `WORKER_URL` for the staging extension build.

- [ ] **Step 6: Smoke-test staging deploy**

```bash
curl -s "$(wrangler deployments list --env staging | head | awk '/url/ {print $2}')/health"
```

Or visit the printed URL in a browser. Expected: `lingua-lens-worker`.

- [ ] **Step 7: Write `worker/README.md`**

```markdown
# LinguaLens Worker

Cloudflare Worker that powers the hover-to-translate feature.

## Endpoints

- `GET /health` — liveness check.
- `POST /translate` — translation endpoint. See `../docs/superpowers/specs/2026-04-20-hover-to-translate-design.md` for the contract.

## Development

```bash
npm install
npm test           # Vitest + Miniflare
npm run dev        # Local Worker at http://127.0.0.1:8787
```

## Deployment

Requires `wrangler login` first.

```bash
npm run deploy:staging
npm run deploy     # production
```

## Config

Set `ALLOWED_ORIGINS` per environment to the extension's origin, e.g.:
`chrome-extension://<your-extension-id>`.
```

- [ ] **Step 8: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/wrangler.toml worker/README.md
git commit -m "build(worker): KV namespaces + staging/prod envs"
```

---

## Task 12: Golden-set test infrastructure

**Files:**
- Create: `worker/test/golden/translations.json`
- Create: `worker/test/golden.test.ts`

Runs against a live Worker URL (staging or prod). Skipped unless `GOLDEN_WORKER_URL` env var is set — this keeps the default `npm test` fast.

- [ ] **Step 1: Seed golden cases**

Create `worker/test/golden/translations.json`:

```json
[
  {
    "name": "bank_river_context",
    "sourceLang": "en",
    "targetLang": "de",
    "videoId": "golden-1",
    "captionWindow": [
      { "idx": 0, "text": "He walked along the river." },
      { "idx": 1, "text": "He sat on the bank." },
      { "idx": 2, "text": "The water was freezing." }
    ],
    "hoveredCaptionIdx": 1,
    "hoveredSpan": { "startChar": 14, "endChar": 18 },
    "mode": "word",
    "acceptableContains": ["Ufer"],
    "unacceptable": ["Bank"]
  },
  {
    "name": "bank_financial_context",
    "sourceLang": "en",
    "targetLang": "de",
    "videoId": "golden-2",
    "captionWindow": [
      { "idx": 0, "text": "I need to deposit a check." },
      { "idx": 1, "text": "I went to the bank." },
      { "idx": 2, "text": "The teller was helpful." }
    ],
    "hoveredCaptionIdx": 1,
    "hoveredSpan": { "startChar": 15, "endChar": 19 },
    "mode": "word",
    "acceptableContains": ["Bank"],
    "unacceptable": ["Ufer"]
  },
  {
    "name": "kick_the_bucket_idiom",
    "sourceLang": "en",
    "targetLang": "de",
    "videoId": "golden-3",
    "captionWindow": [
      { "idx": 0, "text": "He was ninety years old." },
      { "idx": 1, "text": "Last week he kicked the bucket." },
      { "idx": 2, "text": "The funeral is on Friday." }
    ],
    "hoveredCaptionIdx": 1,
    "hoveredSpan": { "startChar": 13, "endChar": 31 },
    "mode": "phrase",
    "acceptableContains": ["gestorben", "Löffel", "abgekratzt"],
    "unacceptable": ["Eimer getreten"]
  },
  {
    "name": "lead_metal_context",
    "sourceLang": "en",
    "targetLang": "de",
    "videoId": "golden-4",
    "captionWindow": [
      { "idx": 0, "text": "The pipe was made of lead." },
      { "idx": 1, "text": "It was heavy and soft." }
    ],
    "hoveredCaptionIdx": 0,
    "hoveredSpan": { "startChar": 21, "endChar": 25 },
    "mode": "word",
    "acceptableContains": ["Blei"],
    "unacceptable": ["Führung", "führt"]
  },
  {
    "name": "lead_verb_context",
    "sourceLang": "en",
    "targetLang": "de",
    "videoId": "golden-5",
    "captionWindow": [
      { "idx": 0, "text": "She will lead the meeting today." },
      { "idx": 1, "text": "Everyone respects her decisions." }
    ],
    "hoveredCaptionIdx": 0,
    "hoveredSpan": { "startChar": 9, "endChar": 13 },
    "mode": "word",
    "acceptableContains": ["leit", "führ"],
    "unacceptable": ["Blei"]
  },
  {
    "name": "bat_animal_context",
    "sourceLang": "en",
    "targetLang": "de",
    "videoId": "golden-6",
    "captionWindow": [
      { "idx": 0, "text": "A bat flew out of the cave." },
      { "idx": 1, "text": "Its wings were silent." }
    ],
    "hoveredCaptionIdx": 0,
    "hoveredSpan": { "startChar": 2, "endChar": 5 },
    "mode": "word",
    "acceptableContains": ["Fledermaus"],
    "unacceptable": ["Schläger"]
  },
  {
    "name": "bat_sports_context",
    "sourceLang": "en",
    "targetLang": "de",
    "videoId": "golden-7",
    "captionWindow": [
      { "idx": 0, "text": "He swung the bat at the ball." },
      { "idx": 1, "text": "It was a home run." }
    ],
    "hoveredCaptionIdx": 0,
    "hoveredSpan": { "startChar": 13, "endChar": 16 },
    "mode": "word",
    "acceptableContains": ["Schläger"],
    "unacceptable": ["Fledermaus"]
  },
  {
    "name": "break_a_leg_idiom",
    "sourceLang": "en",
    "targetLang": "de",
    "videoId": "golden-8",
    "captionWindow": [
      { "idx": 0, "text": "She was about to go on stage." },
      { "idx": 1, "text": "Break a leg!" },
      { "idx": 2, "text": "The crowd was waiting." }
    ],
    "hoveredCaptionIdx": 1,
    "hoveredSpan": { "startChar": 0, "endChar": 12 },
    "mode": "phrase",
    "acceptableContains": ["Hals- und Beinbruch", "viel Glück", "Toi"],
    "unacceptable": ["Brich ein Bein"]
  },
  {
    "name": "spanish_ser_vs_estar",
    "sourceLang": "es",
    "targetLang": "en",
    "videoId": "golden-9",
    "captionWindow": [
      { "idx": 0, "text": "Mi hermana es alta." },
      { "idx": 1, "text": "Mide un metro setenta y cinco." }
    ],
    "hoveredCaptionIdx": 0,
    "hoveredSpan": { "startChar": 11, "endChar": 13 },
    "mode": "word",
    "acceptableContains": ["is"],
    "unacceptable": []
  },
  {
    "name": "japanese_particle_context",
    "sourceLang": "ja",
    "targetLang": "en",
    "videoId": "golden-10",
    "captionWindow": [
      { "idx": 0, "text": "学校に行きます。" },
      { "idx": 1, "text": "毎朝早く起きます。" }
    ],
    "hoveredCaptionIdx": 0,
    "hoveredSpan": { "startChar": 0, "endChar": 2 },
    "mode": "word",
    "acceptableContains": ["school"],
    "unacceptable": []
  }
]
```

- [ ] **Step 2: Create `worker/test/golden.test.ts`**

```ts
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
```

- [ ] **Step 3: Run once against staging to verify**

```bash
cd worker
GOLDEN_WORKER_URL="https://lingua-lens-worker-staging.<you>.workers.dev" \
GOLDEN_ORIGIN="chrome-extension://<staging-extension-id>" \
npm test -- golden
```

(The `<staging-extension-id>` needs to be added to `ALLOWED_ORIGINS` for staging. Update wrangler.toml + redeploy if the golden-test Origin is being rejected — use `chrome-extension://golden-test` and whitelist that.)

Expected: Review failures manually. Target is ≥90% pass. Iterate on the prompt if quality is low before proceeding.

- [ ] **Step 4: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/test/golden/ worker/test/golden.test.ts
git commit -m "test(worker): golden-set quality suite (10 seed cases)"
```

---

## Task 13: Webpack DefinePlugin for WORKER_URL + CACHE_SCHEMA_VERSION

**Files:**
- Modify: `webpack.config.js`
- Modify: `src/manifest.json`

- [ ] **Step 1: Add DefinePlugin to `webpack.config.js`**

Find the `plugins: [` array (around line 112) and insert the DefinePlugin entry right after `new webpack.ProgressPlugin(),`:

```js
    new webpack.ProgressPlugin(),
    new webpack.DefinePlugin({
      __WORKER_URL__: JSON.stringify(
        process.env.WORKER_URL || 'https://lingua-lens-worker-staging.example.workers.dev'
      ),
      __CACHE_SCHEMA_VERSION__: JSON.stringify(process.env.CACHE_SCHEMA_VERSION || 'v1'),
    }),
    // clean the build folder
    new CleanWebpackPlugin({
```

- [ ] **Step 2: Add `host_permissions` to `src/manifest.json`**

Replace the current manifest's `permissions` block and add `host_permissions` — final file:

```json
{
  "name": "LinguaLens",
  "version": "0.1.0",
  "description": "Learn languages on YouTube — auto-fetches subtitles so you can follow along, slow down, and study while you watch.",
  "manifest_version": 3,
  "background": { "service_worker": "background.bundle.js" },
  "action": {
    "default_popup": "popup.html",
    "default_icon": "lingua-lens-48.png"
  },
  "icons": {
    "16": "lingua-lens-16.png",
    "48": "lingua-lens-48.png",
    "128": "lingua-lens-128.png"
  },
  "permissions": ["storage", "activeTab"],
  "host_permissions": ["https://*.workers.dev/*"],
  "content_scripts": [
    {
      "matches": ["https://www.youtube.com/*"],
      "js": ["contentScript.bundle.js"],
      "all_frames": false
    }
  ],
  "web_accessible_resources": [
    {
      "resources": ["*.png"],
      "matches": ["https://www.youtube.com/*"]
    }
  ]
}
```

- [ ] **Step 3: Build to confirm no webpack errors**

```bash
WORKER_URL="https://lingua-lens-worker-staging.example.workers.dev" npm run build
```

Expected: build succeeds.

- [ ] **Step 4: Commit**

```bash
git add webpack.config.js src/manifest.json
git commit -m "build: DefinePlugin for WORKER_URL + host_permissions for Worker"
```

---

## Task 14: translationClient

**Files:**
- Create: `src/pages/Content/translation/translationClient.js`
- Create: `src/pages/Content/translation/translationClient.test.js`

Orchestrates: hover-intent dwell (200ms default), cache lookup, fetch with AbortController, cancellation on re-hover, sentence-mode pre-fetch. Exposes a pure-async `translate(key)` for TokenizedSubtitle to call and a `prefetchSentence(captionIdx)` for caption-change hook.

- [ ] **Step 1: Write failing tests**

Create `src/pages/Content/translation/translationClient.test.js`:

```js
import { TranslationClient } from './translationClient';
import { TranslationCache } from './translationCache';

function mockFetchOk(payload) {
  return jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => payload,
  });
}

describe('TranslationClient', () => {
  const baseArgs = () => ({
    cache: new TranslationCache({ schemaVersion: `t${Math.random()}` }),
    workerUrl: 'https://worker.test',
    sourceLang: 'en',
    targetLang: 'de',
    videoId: 'v1',
  });

  test('cache hit returns without fetching', async () => {
    const args = baseArgs();
    await args.cache.put(
      { videoId: 'v1', captionIdx: 0, startChar: 0, endChar: 4, mode: 'word', targetLang: 'de' },
      { translation: 'Hallo' }
    );
    const fetchImpl = jest.fn();
    const client = new TranslationClient({ ...args, fetchImpl });
    const result = await client.translate({
      captionWindow: [{ idx: 0, text: 'Hallo world' }],
      captionIdx: 0,
      span: { startChar: 0, endChar: 4 },
      mode: 'word',
    });
    expect(result.translation).toBe('Hallo');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('cache miss calls the worker and caches result', async () => {
    const args = baseArgs();
    const fetchImpl = mockFetchOk({ translation: 'Ufer' });
    const client = new TranslationClient({ ...args, fetchImpl });
    const result = await client.translate({
      captionWindow: [{ idx: 5, text: 'river bank here' }],
      captionIdx: 5,
      span: { startChar: 6, endChar: 10 },
      mode: 'word',
    });
    expect(result.translation).toBe('Ufer');
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const fetchImpl2 = jest.fn();
    const client2 = new TranslationClient({ ...args, fetchImpl: fetchImpl2 });
    const second = await client2.translate({
      captionWindow: [{ idx: 5, text: 'river bank here' }],
      captionIdx: 5,
      span: { startChar: 6, endChar: 10 },
      mode: 'word',
    });
    expect(second.translation).toBe('Ufer');
    expect(fetchImpl2).not.toHaveBeenCalled();
  });

  test('concurrent identical requests de-duplicate to one network call', async () => {
    const args = baseArgs();
    let resolveFetch;
    const fetchImpl = jest.fn().mockImplementation(
      () =>
        new Promise((r) => {
          resolveFetch = () =>
            r({ ok: true, status: 200, json: async () => ({ translation: 'Ufer' }) });
        })
    );
    const client = new TranslationClient({ ...args, fetchImpl });
    const req = {
      captionWindow: [{ idx: 5, text: 'river bank here' }],
      captionIdx: 5,
      span: { startChar: 6, endChar: 10 },
      mode: 'word',
    };
    const a = client.translate(req);
    const b = client.translate(req);
    resolveFetch();
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra.translation).toBe('Ufer');
    expect(rb.translation).toBe('Ufer');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test('prefetchSentence fires a sentence-mode request', async () => {
    const args = baseArgs();
    const fetchImpl = mockFetchOk({ translation: 'Ganzer Satz' });
    const client = new TranslationClient({ ...args, fetchImpl });
    await client.prefetchSentence({
      captionWindow: [{ idx: 0, text: 'A whole sentence.' }],
      captionIdx: 0,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.mode).toBe('sentence');
    expect(body.hoveredSpan.startChar).toBe(0);
    expect(body.hoveredSpan.endChar).toBe('A whole sentence.'.length);
  });

  test('worker 429 rejects with a typed error', async () => {
    const args = baseArgs();
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: 'rate_limited', retryAfterSec: 30 }),
    });
    const client = new TranslationClient({ ...args, fetchImpl });
    await expect(
      client.translate({
        captionWindow: [{ idx: 0, text: 'x' }],
        captionIdx: 0,
        span: { startChar: 0, endChar: 1 },
        mode: 'word',
      })
    ).rejects.toMatchObject({ code: 'rate_limited', retryAfterSec: 30 });
  });
});
```

- [ ] **Step 2: Run, confirm failures**

Run: `npm test -- translationClient`

- [ ] **Step 3: Implement `translationClient.js`**

Create `src/pages/Content/translation/translationClient.js`:

```js
export class TranslationError extends Error {
  constructor(code, message, retryAfterSec) {
    super(message);
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

function buildCaptionWindow(allCaptions, captionIdx, radius = 4) {
  const start = Math.max(0, captionIdx - radius);
  const end = Math.min(allCaptions.length, captionIdx + radius + 1);
  return allCaptions.slice(start, end).map((c, i) => ({
    idx: start + i,
    text: c.text,
  }));
}

export class TranslationClient {
  constructor({ cache, workerUrl, sourceLang, targetLang, videoId, fetchImpl }) {
    this.cache = cache;
    this.workerUrl = workerUrl;
    this.sourceLang = sourceLang;
    this.targetLang = targetLang;
    this.videoId = videoId;
    this._fetch = fetchImpl || ((...args) => fetch(...args));
    this._inflight = new Map();
  }

  _cacheKey({ captionIdx, span, mode }) {
    return {
      videoId: this.videoId,
      captionIdx,
      startChar: span.startChar,
      endChar: span.endChar,
      mode,
      targetLang: this.targetLang,
    };
  }

  _inflightKey(key) {
    return `${key.videoId}::${key.captionIdx}::${key.startChar}-${key.endChar}::${key.mode}::${key.targetLang}`;
  }

  async translate({ captionWindow, captionIdx, span, mode }) {
    const cacheKey = this._cacheKey({ captionIdx, span, mode });
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    const ikey = this._inflightKey(cacheKey);
    if (this._inflight.has(ikey)) return this._inflight.get(ikey);

    const promise = (async () => {
      try {
        const body = {
          sourceLang: this.sourceLang,
          targetLang: this.targetLang,
          videoId: this.videoId,
          captionWindow,
          hoveredCaptionIdx: captionIdx,
          hoveredSpan: span,
          mode,
        };
        const res = await this._fetch(`${this.workerUrl}/translate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new TranslationError(err.error || `http_${res.status}`, err.error || `HTTP ${res.status}`, err.retryAfterSec);
        }
        const json = await res.json();
        await this.cache.put(cacheKey, json);
        return json;
      } finally {
        this._inflight.delete(ikey);
      }
    })();

    this._inflight.set(ikey, promise);
    return promise;
  }

  async prefetchSentence({ captionWindow, captionIdx }) {
    const hovered = captionWindow.find((c) => c.idx === captionIdx);
    if (!hovered) return;
    const span = { startChar: 0, endChar: hovered.text.length };
    return this.translate({ captionWindow, captionIdx, span, mode: 'sentence' }).catch(
      () => undefined
    );
  }
}

export { buildCaptionWindow };
```

- [ ] **Step 4: Run tests**

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/pages/Content/translation/translationClient.js src/pages/Content/translation/translationClient.test.js
git commit -m "feat(translation): TranslationClient with dedup + cache + sentence prefetch"
```

---

## Task 15: HoverTooltip component

**Files:**
- Create: `src/pages/Content/translation/HoverTooltip.jsx`

A dumb presentational component. Takes a `translation` object and positioning coords; renders the three-tier card. Uses a React portal so it escapes the video player's overflow.

- [ ] **Step 1: Implement `HoverTooltip.jsx`**

```jsx
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { styled } from '@material-ui/core/styles';

const Card = styled('div')({
  position: 'fixed',
  zIndex: 2147483647,
  minWidth: '180px',
  maxWidth: '360px',
  padding: '10px 12px',
  background: 'rgba(24, 24, 32, 0.96)',
  color: '#fff',
  borderRadius: '8px',
  fontFamily: 'sans-serif',
  fontSize: '14px',
  lineHeight: 1.4,
  boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
  pointerEvents: 'auto',
});

const Translation = styled('div')({
  fontWeight: 600,
  color: '#64d2c8',
  marginBottom: '2px',
});

const Lemma = styled('div')({
  fontSize: '12px',
  color: '#aaa',
  marginBottom: '6px',
});

const ExpandButton = styled('button')({
  background: 'none',
  border: 'none',
  color: '#64d2c8',
  cursor: 'pointer',
  padding: 0,
  fontSize: '12px',
  marginTop: '4px',
});

const Explanation = styled('div')({
  marginTop: '6px',
  paddingTop: '6px',
  borderTop: '1px solid rgba(255,255,255,0.1)',
  fontSize: '13px',
  color: '#ddd',
});

const ErrorText = styled('div')({
  color: '#ff6b6b',
  fontSize: '13px',
});

/**
 * @param {{
 *   state: 'loading' | 'ready' | 'error',
 *   translation?: { translation: string, lemma?: string, partOfSpeech?: string, explanation?: string, senseNote?: string },
 *   errorMessage?: string,
 *   anchor: { x: number, y: number },
 * }} props
 */
export default function HoverTooltip({ state, translation, errorMessage, anchor }) {
  const [expanded, setExpanded] = useState(false);
  const canExpand = Boolean(translation?.explanation || translation?.senseNote);

  const style = {
    left: `${anchor.x}px`,
    top: `${anchor.y}px`,
    transform: 'translate(-50%, -110%)',
  };

  let body;
  if (state === 'loading') {
    body = <div style={{ color: '#aaa' }}>Translating…</div>;
  } else if (state === 'error') {
    body = <ErrorText>{errorMessage || 'Translation unavailable'}</ErrorText>;
  } else if (translation) {
    body = (
      <>
        <Translation>{translation.translation}</Translation>
        {translation.lemma && (
          <Lemma>
            {translation.lemma}
            {translation.partOfSpeech ? ` · ${translation.partOfSpeech}` : ''}
          </Lemma>
        )}
        {canExpand && !expanded && (
          <ExpandButton onClick={() => setExpanded(true)}>Show more</ExpandButton>
        )}
        {expanded && (
          <Explanation>
            {translation.senseNote && <div><em>{translation.senseNote}</em></div>}
            {translation.explanation && <div>{translation.explanation}</div>}
          </Explanation>
        )}
      </>
    );
  }

  return createPortal(<Card style={style}>{body}</Card>, document.body);
}
```

- [ ] **Step 2: Commit**

```bash
git add src/pages/Content/translation/HoverTooltip.jsx
git commit -m "feat(translation): HoverTooltip with 3-tier progressive disclosure"
```

---

## Task 16: TokenizedSubtitle component

**Files:**
- Create: `src/pages/Content/translation/TokenizedSubtitle.jsx`

Renders each word token as a hoverable span. Owns: hover-intent dwell timer, active-span state, range selection, tooltip anchoring. Calls `translationClient.translate(...)` on dwell or selection-end.

- [ ] **Step 1: Implement `TokenizedSubtitle.jsx`**

```jsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { styled } from '@material-ui/core/styles';
import { tokenize } from './tokenize';
import HoverTooltip from './HoverTooltip';

const HOVER_DWELL_MS = 200;

const WordSpan = styled('span')({
  cursor: 'pointer',
  padding: '0 1px',
  borderRadius: '2px',
  transition: 'background-color 80ms',
  '&:hover, &[data-active="true"]': {
    backgroundColor: 'rgba(100, 210, 200, 0.25)',
  },
});

const SelectedSpan = styled('span')({
  backgroundColor: 'rgba(100, 210, 200, 0.4)',
  padding: '0 1px',
  borderRadius: '2px',
});

export default function TokenizedSubtitle({
  caption,
  captionIdx,
  captionWindow,
  sourceLang,
  translationClient,
  onHover,
}) {
  const tokens = useMemo(() => tokenize(caption.text, sourceLang), [caption.text, sourceLang]);

  const [tooltipState, setTooltipState] = useState('idle');
  const [tooltipTranslation, setTooltipTranslation] = useState(null);
  const [tooltipError, setTooltipError] = useState(null);
  const [tooltipAnchor, setTooltipAnchor] = useState(null);
  const [selection, setSelection] = useState(null); // {startCharIdx, endCharIdx}

  const dwellTimerRef = useRef(null);
  const activeRequestRef = useRef(0);
  const selectingRef = useRef(false);

  useEffect(() => {
    setTooltipState('idle');
    setTooltipTranslation(null);
    setTooltipError(null);
    setSelection(null);
    if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
    activeRequestRef.current++;
  }, [captionIdx]);

  const requestTranslation = async (span, mode, anchorEl) => {
    const reqId = ++activeRequestRef.current;
    const rect = anchorEl.getBoundingClientRect();
    setTooltipAnchor({ x: rect.left + rect.width / 2, y: rect.top });
    setTooltipState('loading');
    setTooltipError(null);
    setTooltipTranslation(null);
    try {
      const result = await translationClient.translate({
        captionWindow,
        captionIdx,
        span,
        mode,
      });
      if (reqId !== activeRequestRef.current) return;
      setTooltipTranslation(result);
      setTooltipState('ready');
    } catch (err) {
      if (reqId !== activeRequestRef.current) return;
      let msg = 'Translation unavailable';
      if (err.code === 'rate_limited') msg = 'Too many requests — try again shortly';
      setTooltipError(msg);
      setTooltipState('error');
    }
  };

  const handleEnter = (tokenIdx, e) => {
    const token = tokens[tokenIdx];
    if (!token.isWord) return;
    if (selectingRef.current) {
      // Extending a drag-select; don't trigger single-word hover.
      setSelection((prev) => {
        if (!prev) return { startCharIdx: token.startChar, endCharIdx: token.endChar };
        return {
          startCharIdx: Math.min(prev.startCharIdx, token.startChar),
          endCharIdx: Math.max(prev.endCharIdx, token.endChar),
        };
      });
      return;
    }
    if (onHover) onHover();
    const target = e.currentTarget;
    dwellTimerRef.current = setTimeout(() => {
      requestTranslation(
        { startChar: token.startChar, endChar: token.endChar },
        'word',
        target
      );
    }, HOVER_DWELL_MS);
  };

  const handleLeave = () => {
    if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
    if (!selectingRef.current) {
      setTimeout(() => {
        // Grace window so user can move into the tooltip.
        setTooltipState('idle');
      }, 120);
    }
  };

  const handleDown = (tokenIdx) => {
    const token = tokens[tokenIdx];
    if (!token.isWord) return;
    selectingRef.current = true;
    setSelection({ startCharIdx: token.startChar, endCharIdx: token.endChar });
  };

  const handleUp = (_tokenIdx, e) => {
    if (!selectingRef.current) return;
    selectingRef.current = false;
    if (!selection) return;
    const { startCharIdx, endCharIdx } = selection;
    if (endCharIdx - startCharIdx <= tokens.find((t) => t.startChar === startCharIdx)?.token.length) {
      // Single-token "selection" — treat as word hover.
      requestTranslation(
        { startChar: startCharIdx, endChar: endCharIdx },
        'word',
        e.currentTarget
      );
    } else {
      requestTranslation(
        { startChar: startCharIdx, endChar: endCharIdx },
        'phrase',
        e.currentTarget
      );
    }
  };

  const isInSelection = (t) =>
    selection && t.startChar >= selection.startCharIdx && t.endChar <= selection.endCharIdx;

  return (
    <>
      <span>
        {tokens.map((t, i) => {
          if (!t.isWord) return <span key={i}>{t.token}</span>;
          const Comp = isInSelection(t) ? SelectedSpan : WordSpan;
          return (
            <Comp
              key={i}
              onMouseEnter={(e) => handleEnter(i, e)}
              onMouseLeave={handleLeave}
              onMouseDown={() => handleDown(i)}
              onMouseUp={(e) => handleUp(i, e)}
            >
              {t.token}
            </Comp>
          );
        })}
      </span>
      {tooltipState !== 'idle' && tooltipAnchor && (
        <HoverTooltip
          state={tooltipState}
          translation={tooltipTranslation}
          errorMessage={tooltipError}
          anchor={tooltipAnchor}
        />
      )}
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/pages/Content/translation/TokenizedSubtitle.jsx
git commit -m "feat(translation): TokenizedSubtitle with hover + range selection"
```

---

## Task 17: Popup target-language picker

**Files:**
- Modify: `src/pages/Popup/Popup.jsx`

- [ ] **Step 1: Replace `Popup.jsx`**

```jsx
import React, { useState, useEffect } from 'react';
import { createMuiTheme, ThemeProvider } from '@material-ui/core/styles';
import Header from './Header';
import { styled } from '@material-ui/core/styles';

const theme = createMuiTheme({
  palette: { primary: { main: '#64d2c8' } },
});

const Body = styled('div')({
  padding: '16px',
  fontFamily: 'sans-serif',
  fontSize: '14px',
  color: '#333',
  minWidth: '280px',
});

const Row = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  marginTop: '8px',
});

const Dot = styled('span')(({ active }) => ({
  width: '8px',
  height: '8px',
  borderRadius: '50%',
  backgroundColor: active === 'true' ? '#4caf50' : '#bbb',
  flexShrink: 0,
}));

const Label = styled('label')({
  display: 'block',
  marginTop: '14px',
  fontSize: '13px',
  color: '#333',
  fontWeight: 500,
});

const Select = styled('select')({
  marginTop: '4px',
  padding: '6px 8px',
  fontSize: '13px',
  width: '100%',
  borderRadius: '6px',
  border: '1px solid #ccc',
});

const HelpText = styled('p')({
  marginTop: '14px',
  color: '#666',
  fontSize: '12px',
  lineHeight: 1.5,
});

const LANGUAGES = [
  ['en', 'English'],
  ['de', 'Deutsch'],
  ['es', 'Español'],
  ['fr', 'Français'],
  ['it', 'Italiano'],
  ['pt', 'Português'],
  ['nl', 'Nederlands'],
  ['sv', 'Svenska'],
  ['pl', 'Polski'],
  ['ru', 'Русский'],
  ['tr', 'Türkçe'],
  ['ja', '日本語'],
  ['zh', '中文'],
  ['ko', '한국어'],
  ['ar', 'العربية'],
];

export default function Popup({ popup }) {
  const [onYouTube, setOnYouTube] = useState(false);
  const [targetLang, setTargetLang] = useState('en');

  useEffect(() => {
    if (!popup) return;
    chrome.tabs.query({ currentWindow: true, active: true }, (tabs) => {
      const url = tabs[0]?.url || '';
      setOnYouTube(url.includes('youtube.com/watch'));
    });
    chrome.storage.sync.get({ targetLang: navigator.language?.split('-')[0] || 'en' }, (s) => {
      setTargetLang(s.targetLang);
    });
  }, []);

  const onChange = (e) => {
    const value = e.target.value;
    setTargetLang(value);
    chrome.storage.sync.set({ targetLang: value });
  };

  return (
    <ThemeProvider theme={theme}>
      <Header />
      <Body>
        <Row>
          <Dot active={String(onYouTube)} />
          <span>{onYouTube ? 'Active on this YouTube video' : 'Not on a YouTube watch page'}</span>
        </Row>
        <Label htmlFor="target-lang">Your native language</Label>
        <Select id="target-lang" value={targetLang} onChange={onChange}>
          {LANGUAGES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Select>
        <HelpText>
          Hover any word in the subtitles to translate. Hold and drag across words to translate a phrase.
          <br />
          Press <strong>C</strong> to toggle · <strong>Q/W</strong> to slow / speed up.
        </HelpText>
      </Body>
    </ThemeProvider>
  );
}
```

- [ ] **Step 2: Build + load the extension, verify the popup renders with the picker**

```bash
WORKER_URL="https://lingua-lens-worker-staging.example.workers.dev" npm run build
```

Expected: build succeeds. Load `build/` in Chrome extensions and open the popup — see the language dropdown.

- [ ] **Step 3: Commit**

```bash
git add src/pages/Popup/Popup.jsx
git commit -m "feat(popup): native-language picker persisted to chrome.storage.sync"
```

---

## Task 18: Wire translation into Subtitles + Content

**Files:**
- Modify: `src/pages/Content/Content.jsx`
- Modify: `src/pages/Content/subtitles/Subtitles.jsx`

- [ ] **Step 1: Update `Content.jsx`** to read `targetLang`, pass `videoId` + `targetLang` + `sourceLang` down

Replace `Content.jsx` with:

```jsx
import React, { useState, useEffect, useRef } from 'react';
import { render } from 'react-dom';
import Subtitles from './subtitles/Subtitles';
import { fetchYouTubeTranscript } from './youtube/transcriptFetcher';

function extractVideoId() {
  try {
    const u = new URL(window.location.href);
    return u.searchParams.get('v') || 'unknown';
  } catch {
    return 'unknown';
  }
}

export default function Content({ video, iconWrapper }) {
  const subsEnabledRef = useRef(true);
  const [subsEnabled, setSubsEnabled] = useState(true);
  const [speedDisplay, setSpeedDisplay] = useState(false);
  const [iconVisible, setIconVisible] = useState(true);
  const [initialSubs, setInitialSubs] = useState(null);
  const [transcriptError, setTranscriptError] = useState(null);
  const [sourceLang, setSourceLang] = useState('en');
  const [targetLang, setTargetLang] = useState('en');
  const [videoId] = useState(extractVideoId());
  const speedRef = useRef(0);
  const editRef = useRef(false);

  useEffect(() => {
    fetchYouTubeTranscript()
      .then(({ subs, languageCode }) => {
        setInitialSubs(subs);
        if (languageCode) setSourceLang(languageCode);
      })
      .catch((err) => {
        console.warn('[LinguaLens] Transcript fetch failed:', err.message);
        setTranscriptError(err.message);
      });
  }, []);

  useEffect(() => {
    chrome.storage.sync.get(
      { targetLang: navigator.language?.split('-')[0] || 'en' },
      (s) => setTargetLang(s.targetLang),
    );
    const onChange = (changes) => {
      if (changes.targetLang?.newValue) setTargetLang(changes.targetLang.newValue);
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);

  useEffect(() => {
    if (!iconWrapper) return;

    render(
      <img
        onClick={() => {
          subsEnabledRef.current = !subsEnabledRef.current;
          setSubsEnabled(subsEnabledRef.current);
        }}
        src={chrome.runtime.getURL('lingua-lens-24.png')}
        alt="LinguaLens"
        title="LinguaLens — toggle subtitles"
        style={{ cursor: 'pointer', width: '24px', height: '24px', opacity: subsEnabled ? 1 : 0.5 }}
      />,
      iconWrapper
    );
  }, [subsEnabled]);

  useEffect(() => {
    document.addEventListener('keydown', (event) => {
      const tag = event.target.nodeName;
      const id = event.target.id;
      if (tag === 'INPUT' || id === 'contenteditable-root') return;

      const key = event.key.toLowerCase();
      if (key === 'c') {
        subsEnabledRef.current = !subsEnabledRef.current;
        setSubsEnabled(subsEnabledRef.current);
        event.preventDefault();
        event.stopPropagation();
      } else if (key === 'q') {
        video.playbackRate = Number((video.playbackRate - 0.25).toFixed(2));
        setSpeedDisplay(video.playbackRate);
        speedRef.current++;
        setTimeout(() => { speedRef.current--; if (!speedRef.current) setSpeedDisplay(false); }, 2000);
        event.preventDefault();
        event.stopPropagation();
      } else if (key === 'w') {
        video.playbackRate = Number((video.playbackRate + 0.25).toFixed(2));
        setSpeedDisplay(video.playbackRate);
        speedRef.current++;
        setTimeout(() => { speedRef.current--; if (!speedRef.current) setSpeedDisplay(false); }, 2000);
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
  }, []);

  return (
    <Subtitles
      video={video}
      subsEnabled={subsEnabled}
      speedDisplay={speedDisplay}
      initialSubs={initialSubs}
      transcriptError={transcriptError}
      editRef={editRef}
      netflix={false}
      disney={false}
      videoId={videoId}
      sourceLang={sourceLang}
      targetLang={targetLang}
    />
  );
}
```

- [ ] **Step 2: Update `transcriptFetcher.js` to return `languageCode`**

Open `src/pages/Content/youtube/transcriptFetcher.js`. Change the top-level `fetchYouTubeTranscript` to return `{subs, languageCode}` instead of just `subs`. Find the return line (at the bottom of the function where `parseTranscriptXml(xmlText)` is returned) and update:

Replace:

```javascript
  return parseTranscriptXml(xmlText);
}
```

With:

```javascript
  return { subs: parseTranscriptXml(xmlText), languageCode: track.languageCode || 'en' };
}
```

And if any other call site exists that used the old return shape, update it. (Currently only `Content.jsx` calls this; the destructure `{subs, languageCode}` handles the new shape.)

- [ ] **Step 3: Update `Subtitles.jsx`** to use `TokenizedSubtitle` and own a `TranslationClient`

Make these two changes to `src/pages/Content/subtitles/Subtitles.jsx`:

**3a.** At the top, add imports and update the function signature. Find the existing imports block (lines 1-9) and add:

```jsx
import { TranslationClient } from '../translation/translationClient';
import { TranslationCache } from '../translation/translationCache';
import TokenizedSubtitle from '../translation/TokenizedSubtitle';
```

Then find the function signature (around line 80):

```jsx
export default function Subtitles({ video, subsEnabled, speedDisplay, netflix, disney, editRef, initialSubs, transcriptError }) {
```

Replace with:

```jsx
export default function Subtitles({ video, subsEnabled, speedDisplay, netflix, disney, editRef, initialSubs, transcriptError, videoId, sourceLang, targetLang }) {
```

**3b.** After the existing `useEffect` hooks, add a memoized translation client and sentence pre-fetch. Find the `useEffect` that depends on `[pos, silenceIndicator, subs, subsEnabled]` (around line 146) and immediately after that hook, insert:

```jsx
  const translationClientRef = useRef(null);
  useEffect(() => {
    if (!videoId || !targetLang) return;
    translationClientRef.current = new TranslationClient({
      cache: new TranslationCache({ schemaVersion: __CACHE_SCHEMA_VERSION__ }),
      workerUrl: __WORKER_URL__,
      sourceLang,
      targetLang,
      videoId,
    });
  }, [videoId, sourceLang, targetLang]);

  // Sentence-mode pre-fetch on caption change.
  useEffect(() => {
    const client = translationClientRef.current;
    if (!client || !subs || subs.length <= 1) return;
    const current = subs[pos];
    if (!current || !current.text) return;
    const radius = 4;
    const start = Math.max(0, pos - radius);
    const end = Math.min(subs.length, pos + radius + 1);
    const captionWindow = subs.slice(start, end).map((s, i) => ({ idx: start + i, text: s.text }));
    client.prefetchSentence({ captionWindow, captionIdx: pos });
  }, [pos, subs]);
```

**3c.** Replace the `SubtitleText` block that uses `dangerouslySetInnerHTML`. Find this (around line 367):

```jsx
              <SubtitleText
                dangerouslySetInnerHTML={{ __html: infoDialog ? infoDialog : subs[pos].text }}
                className={classes.root}
                style={{
                  userSelect: editMode ? 'text' : 'none',
                  color: subtitleColor,
                }}
              ></SubtitleText>
```

Replace with:

```jsx
              <SubtitleText
                className={classes.root}
                style={{
                  userSelect: editMode ? 'text' : 'none',
                  color: subtitleColor,
                }}
              >
                {infoDialog ? (
                  <span dangerouslySetInnerHTML={{ __html: infoDialog }} />
                ) : translationClientRef.current && subs[pos] && subs[pos].text && subs[pos].start !== undefined ? (
                  <TokenizedSubtitle
                    caption={subs[pos]}
                    captionIdx={pos}
                    captionWindow={(() => {
                      const radius = 4;
                      const start = Math.max(0, pos - radius);
                      const end = Math.min(subs.length, pos + radius + 1);
                      return subs.slice(start, end).map((s, i) => ({ idx: start + i, text: s.text }));
                    })()}
                    sourceLang={sourceLang}
                    translationClient={translationClientRef.current}
                  />
                ) : (
                  <span dangerouslySetInnerHTML={{ __html: subs[pos].text }} />
                )}
              </SubtitleText>
```

The guard `subs[pos].start !== undefined` keeps the legacy "No subtitles loaded" placeholder from being tokenized.

- [ ] **Step 4: Add `__WORKER_URL__` and `__CACHE_SCHEMA_VERSION__` globals to the eslint config / ts types**

Create `src/global.d.ts` (or append if it exists):

```ts
declare const __WORKER_URL__: string;
declare const __CACHE_SCHEMA_VERSION__: string;
```

- [ ] **Step 5: Build**

```bash
WORKER_URL="https://lingua-lens-worker-staging.<you>.workers.dev" npm run build
```

Expected: build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/pages/Content/Content.jsx src/pages/Content/subtitles/Subtitles.jsx src/pages/Content/youtube/transcriptFetcher.js src/global.d.ts
git commit -m "feat(translation): wire TokenizedSubtitle + client + sentence prefetch into Subtitles"
```

---

## Task 19: Register extension origin with the staging Worker + full integration test

**Files:**
- Modify: `worker/wrangler.toml` (ALLOWED_ORIGINS)

- [ ] **Step 1: Get the unpacked extension ID**

1. Run `npm run build` with `WORKER_URL=<staging>` (if not already built).
2. In Chrome: `chrome://extensions` → Load unpacked → select `build/`.
3. Note the generated ID (e.g. `abcdefghijklmnop...`). Copy it.

- [ ] **Step 2: Update staging `ALLOWED_ORIGINS`**

Edit `worker/wrangler.toml`, set in the `[env.staging.vars]` block:

```toml
ALLOWED_ORIGINS = "chrome-extension://<your-extension-id>"
```

- [ ] **Step 3: Redeploy staging**

```bash
cd worker && npx wrangler deploy --env staging
```

- [ ] **Step 4: Smoke-test in the browser**

Open a TED Talk on YouTube with captions. Verify:

- Captions appear over the video (phase 1 still works).
- Hovering a word in the caption shows a tooltip within ~2s.
- Tooltip displays a context-aware translation (pick a polysemous word like "bank" / "lead" / "run" for a hard test).
- Dragging across words shows a phrase translation.
- Re-hovering the same word is instant (cache hit).
- Toggling captions off/on (press `C`) continues to work.

If any step fails: open DevTools → check Network for the `/translate` request. 403 → Origin mismatch; 400 → request schema; 429 → rate limit; 502 → upstream/model.

- [ ] **Step 5: Commit**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/wrangler.toml
git commit -m "build(worker): allow staging extension origin"
```

---

## Task 20: Run golden set against staging + spec gate

**Files:** none

- [ ] **Step 1: Run the golden set against the deployed staging Worker**

First, temporarily allow a "golden-test" origin in staging so the golden test runner (which doesn't have an extension origin) can hit it:

```toml
# worker/wrangler.toml [env.staging.vars]
ALLOWED_ORIGINS = "chrome-extension://<your-extension-id>,chrome-extension://golden-test"
```

Redeploy:

```bash
cd worker && npx wrangler deploy --env staging
```

Run golden set:

```bash
cd worker
GOLDEN_WORKER_URL="https://lingua-lens-worker-staging.<you>.workers.dev" \
GOLDEN_ORIGIN="chrome-extension://golden-test" \
npm test -- golden
```

Expected: ≥9/10 cases pass. Manually review failures — is the translation actually wrong, or is the acceptance criterion too narrow? Update `acceptableContains` if the latter; iterate on `PROMPT_VERSION` (bump to `v2` with new wording) if the former.

- [ ] **Step 2: Document the pass rate**

Append to `worker/README.md`:

```markdown

## Golden-set quality

Last run: YYYY-MM-DD → X/10 passed. See `test/golden/translations.json`.
Target: ≥90% before production deploy. Populate more cases (target: 30+) as usage reveals weaknesses.
```

- [ ] **Step 3: If pass rate < 90%, iterate on the prompt before proceeding**

Bump `PROMPT_VERSION` to `v2` in both `worker/src/prompt.ts` and `CACHE_SCHEMA_VERSION` in the extension build env. Re-deploy + re-run golden set. Repeat until ≥90%.

- [ ] **Step 4: Commit the final golden results + prompt**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git add worker/README.md worker/src/prompt.ts
git commit -m "test(worker): golden-set baseline + prompt tuning"
```

---

## Task 21: Production deploy

**Files:** none

- [ ] **Step 1: Build extension pointed at prod Worker**

```bash
WORKER_URL="https://lingua-lens-worker.<you>.workers.dev" \
CACHE_SCHEMA_VERSION="v1" \
npm run build
```

- [ ] **Step 2: Set prod `ALLOWED_ORIGINS`**

You'll need the eventual Chrome Web Store extension ID (stable once published) OR use the unpacked ID for now. Edit `worker/wrangler.toml` top-level `[vars]`:

```toml
ALLOWED_ORIGINS = "chrome-extension://<prod-extension-id>"
```

- [ ] **Step 3: Deploy prod Worker**

```bash
cd worker && npx wrangler deploy
```

- [ ] **Step 4: Smoke-test the prod build in Chrome**

Same checklist as Task 19 Step 4 but against prod.

- [ ] **Step 5: Push the branch**

```bash
cd /Users/linuskomnick/Developer/LinguaLens
git push origin feat/phase2-hover-translate
```

(Branch was created off `feat/phase1` at the start of execution.)

---

## Scope gate — MVP ships when ALL of:

- [ ] Client unit tests (tokenize, cache, client) pass.
- [ ] Worker unit + integration tests pass.
- [ ] Golden set ≥ 90% pass against prod Worker.
- [ ] Manual browser test on 3+ videos across 2+ source languages: hover works, phrase works, cache-hit is instant, error states are visible.
- [ ] Rate limit + daily budget enforced (verified by temporarily lowering the limits and hitting the 429).
- [ ] CORS confirmed to reject non-extension origins (curl test from shell returns 403).
