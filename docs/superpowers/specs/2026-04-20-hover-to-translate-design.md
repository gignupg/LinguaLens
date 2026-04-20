# LinguaLens Hover-to-Translate — Design Spec

**Status:** approved design, pending implementation plan
**Date:** 2026-04-20
**Branch target:** `feat/phase2-hover-translate` (to be created from `feat/phase1`)

---

## Goal

Turn LinguaLens from a caption overlay into a language-learning tool. A learner hovers a word (or selects a phrase) in the on-video caption and gets a **contextually correct** translation in their native language, with optional in-language explanation. The hover must feel fast. The translation must be right *for this sentence*, not a dictionary default.

## Non-goals (this spec)

- Saved-vocab / SRS flashcards
- User accounts, login, Supabase
- Offline fallback translator
- Cross-caption hover (selecting across caption boundaries)
- Click-to-define on already-watched captions (history panel)

Each is valuable; none is required for MVP.

## Quality bar (north star)

The differentiator versus every click-to-define extension is **context-aware translation quality**. The LLM always receives a window of surrounding captions and must translate the hovered span *as used in this sentence*. Decisions throughout this spec favor quality over convenience, latency, or cost — in that order.

## Architecture at a glance

```
┌─────────────────────────────────────────┐      HTTPS        ┌──────────────────────────────┐
│ Chrome Extension (MV3)                  │ ───────────────►  │ Cloudflare Worker            │
│                                         │    /translate     │                              │
│  Content script                         │                   │  - Build prompt              │
│   ├─ transcriptFetcher (phase 1)        │                   │  - KV cache lookup           │
│   ├─ tokenize(caption)                  │                   │  - Workers AI call           │
│   ├─ TokenizedSubtitle (render)         │                   │  - JSON-mode response        │
│   ├─ HoverTooltip                       │                   │  - Rate limit (per IP)       │
│   ├─ translationClient                  │                   │  - Daily budget guard        │
│   │   (hover-intent, cache, requests)   │                   │                              │
│   └─ translationCache (IndexedDB)       │                   │  Env:                        │
│                                         │                   │   AI binding (Workers AI)    │
│  Popup                                  │                   │   KV: TRANSLATION_CACHE      │
│   └─ target-language picker             │                   │   RATE_LIMIT (KV or D1)      │
└─────────────────────────────────────────┘                   └──────────────────────────────┘
                                                                        │
                                                                        ▼
                                                          @cf/google/gemma-4-26b-a4b-it
```

## Component breakdown

### Client (extension)

Files added under `src/pages/Content/translation/`:

| File | Responsibility |
|---|---|
| `tokenize.js` | Turn a caption's `text` into `[{token, startChar, endChar, isWord}]`. Uses `Intl.Segmenter({granularity:'word'})` — handles CJK + space-delimited languages uniformly. Preserves punctuation as non-word tokens so rendering is lossless. |
| `TokenizedSubtitle.jsx` | Replaces the current `dangerouslySetInnerHTML` in `Subtitles.jsx:367`. Renders each word token as a `<span>` with `onMouseEnter` / `onMouseLeave` / `onMouseDown` / `onMouseUp` handlers. Supports click-drag and shift-click to extend a selection across tokens in the *same* caption. |
| `HoverTooltip.jsx` | Floating card positioned relative to the hovered span. Three tiers: (1) translation, (2) lemma + part of speech (single-word only), (3) expand → in-language explanation + sense note. Uses a portal so it escapes the video player's `overflow:hidden`. Dismisses on mouse-leave with a small grace window so the user can move into the tooltip. |
| `translationClient.js` | Orchestrates: hover-intent dwell (default 200 ms), cache lookup, request build, request debounce, cancellation on hover-out. Also pre-fetches a `mode:'sentence'` translation of the currently-visible caption on caption-change. Exposes `translate({mode, captionIdx, span}) → Promise<Translation>`. |
| `translationCache.js` | Thin IndexedDB wrapper. Key: `${videoId}::${captionIdx}::${startChar}-${endChar}::${mode}::${targetLang}`. The IndexedDB **database name** includes a `CACHE_SCHEMA_VERSION` baked into the extension at build time (e.g. `lingualens-cache-v1`); bumping the Worker's `PROMPT_VERSION` or the `MODEL_BINDING` is paired with a bump of `CACHE_SCHEMA_VERSION` in the extension release — the old DB is orphaned, a fresh one is created, and no stale entries leak through. Value: the full `Translation` JSON returned by the Worker. TTL: none. LRU evict at 10k entries per video. |

Files modified:

| File | Change |
|---|---|
| `src/pages/Content/subtitles/Subtitles.jsx` | Swap `SubtitleText` inner HTML for `<TokenizedSubtitle captionIdx={pos} caption={subs[pos]} />`. Add pre-fetch trigger in the existing caption-change effect. |
| `src/pages/Content/Content.jsx` | Pass `videoId` (extracted from URL) and `targetLang` (from `chrome.storage.sync`) down into `Subtitles`. |
| `src/pages/Popup/Popup.jsx` | Add target-language `<select>` (native `<select>` styled to match). Default: browser UI language from `navigator.language`. Persists to `chrome.storage.sync.targetLang`. |
| `src/manifest.json` | Add `host_permissions: ["https://<worker-host>"]` for the Worker endpoint. |

### Worker (Cloudflare)

New sibling directory `worker/` in the repo. Deployed separately from the extension via `wrangler`.

| File | Responsibility |
|---|---|
| `worker/src/index.ts` | `POST /translate` handler. Request validation (zod), cache lookup, model call, cache write, response. |
| `worker/src/prompt.ts` | Prompt construction. Versioned via a `PROMPT_VERSION` constant; prompt version is part of the cache key so we can invalidate cleanly when we tune. |
| `worker/src/schema.ts` | Zod schemas for request and response. Response schema is handed to Workers AI as the JSON-mode schema. |
| `worker/src/rateLimit.ts` | Token-bucket per-IP rate limiter backed by KV. 60 req/min/IP. |
| `worker/src/budget.ts` | Per-day global token counter in KV. Soft cap → log warning. Hard cap → 429. |
| `worker/wrangler.toml` | Bindings: `AI` (Workers AI), `TRANSLATION_CACHE` (KV), `RATE_LIMIT` (KV), `BUDGET` (KV). |

## API contract

### Request — `POST /translate`

```json
{
  "sourceLang": "en",
  "targetLang": "de",
  "videoId": "dQw4w9WgXcQ",
  "captionWindow": [
    { "idx": 12, "text": "He ran down the bank." },
    { "idx": 13, "text": "The river was freezing that morning." },
    { "idx": 14, "text": "..." }
  ],
  "hoveredCaptionIdx": 12,
  "hoveredSpan": { "startChar": 11, "endChar": 15 },
  "mode": "word"
}
```

- `captionWindow`: previous 4 + current + next 4 captions. Fewer if near transcript boundaries.
- `hoveredSpan`: character offsets inside the `hoveredCaptionIdx` caption's `text`.
- `mode`: `"word"` | `"phrase"` | `"sentence"`. Controls response shape and prompt wording.

### Response

```json
{
  "translation": "Ufer",
  "lemma": "bank",
  "partOfSpeech": "noun",
  "explanation": "Here 'bank' means the edge of the river, not a financial institution. Disambiguated by the following sentence about the freezing river.",
  "senseNote": "river-bank sense",
  "model": "@cf/google/gemma-4-26b-a4b-it",
  "promptVersion": "v1",
  "cached": false
}
```

- `lemma` / `partOfSpeech`: only present when `mode: "word"`.
- `explanation` / `senseNote`: only populated when the hovered span is ambiguous or idiomatic — the prompt instructs the model to skip them for trivially-unambiguous spans.
- `cached: true` on KV hits.

### Error responses

- `400` — malformed request (zod failure). Body: `{error, details}`.
- `429` — per-IP rate limit or daily budget hit. Body: `{error, retryAfterSec}`.
- `502` — upstream (Workers AI) failure. Client retries once with exponential backoff, then shows "Translation unavailable — retry".

## Prompt shape (v1)

Stored in `worker/src/prompt.ts`. Structure (filled at call time):

```
SYSTEM:
You are a high-quality translator for a language-learning tool.
Translate the MARKED span from {sourceLang} to {targetLang}.

Hard rules:
- Translate the marked span AS USED in the surrounding captions, not its
  dictionary-default meaning. Disambiguate polysemy from context.
- If the marked span is a fixed expression or idiom, translate idiomatically
  and set senseNote.
- Respond with JSON matching the provided schema. No prose outside JSON.
- Omit explanation and senseNote when the translation is trivially unambiguous.

USER:
Surrounding captions (previous to next):
[12] He ran down the <<<bank>>>.
[13] The river was freezing that morning.
[14] ...

Marked span: "bank" (caption 12, chars 11–15)
Mode: word
Source language: en
Target language: de
```

- The marked span is delimited by `<<<…>>>` inline in the caption text. The model gets both the delimited inline form and the redundant explicit `hoveredSpan` description — redundancy is cheap and helps the model avoid mis-identifying the target.
- Workers AI is called with `response_format: { type: "json_schema", json_schema: ResponseSchema }` so output is constrained.
- For `mode: "phrase"` and `mode: "sentence"`, the prompt omits the lemma/POS requirement and asks for one-shot idiomatic translation + optional sense note.

## Data flow

**Hover path:**
1. User enters a word token. `translationClient` starts a 200 ms dwell timer.
2. If the user leaves before 200 ms, the timer is cancelled — no request.
3. On dwell, client computes the cache key, checks IndexedDB. Hit → render tooltip (typically <20 ms).
4. Miss → client builds the request (current caption window from `subsRef.current`, hovered span character offsets, `targetLang` from storage) and `POST`s to the Worker.
5. Worker validates, checks KV cache keyed on hash of `{sourceLang, targetLang, captionWindow, hoveredSpan, mode, promptVersion, model}`. Hit → return with `cached: true`. Miss → Workers AI call → parse JSON → write KV → return.
6. Client writes response to IndexedDB and renders tooltip.
7. If the user hovers a new token before the response arrives, the in-flight request is cancelled (`AbortController`).

**Pre-fetch path:**
- On caption change (`pos` increments), `translationClient` kicks off a background `mode: "sentence"` request for the new current caption, if not already in IndexedDB. The user hovering the caption body (not a specific word) shows this full-sentence translation.

**Range selection path:**
- `mouseDown` on a word token starts a selection. `mouseEnter` on subsequent tokens extends it (within the same caption). `mouseUp` triggers a `mode: "phrase"` request with the combined character span.

## Error handling

| Condition | Behavior |
|---|---|
| Network offline | Tooltip shows "Translation unavailable — check connection". No retry loop. |
| Worker 4xx (validation) | Log to console, show generic "Translation unavailable". Never retry (it's our bug). |
| Worker 429 (rate/budget) | Tooltip shows "Too many requests — try again in a moment". Respect `retryAfterSec`. |
| Worker 5xx or AbortError (timeout >10 s) | Retry once with 500 ms backoff. If still failing, show "Translation unavailable — retry" with a retry button. |
| Malformed JSON from model | Worker returns 502 after one internal retry with a repair prompt. Client treats as 5xx above. |
| `hoveredSpan` out of bounds | Validation 400. Client logs and silently drops. |

No silent failures. No fallback translator.

## Testing

**Unit tests (client, Jest):**
- `tokenize`: snapshot tests on en, de, es, ja (CJK), zh. Punctuation preserved; word vs non-word classification.
- `translationCache`: put/get round-trip, LRU eviction at cap, key collisions impossible (property test on key format).
- `translationClient`: dwell timer cancels on leave; in-flight request cancelled on re-hover; sentence pre-fetch debounced per caption change.

**Unit tests (worker, Vitest + Miniflare):**
- `schema`: invalid requests rejected with clear errors.
- `prompt`: snapshot of rendered prompt for a representative request. Protects against accidental prompt drift.
- `rateLimit`: 60 requests OK, 61st returns 429; resets after window.
- Cache key hash: stable across runs, changes when any input component changes.

**Quality golden set (the one that matters):**
- `worker/test/golden/translations.json` — 30+ manually curated hard cases:
  - English polysemy disambiguated by following sentence (bank, bat, bark, lead, …)
  - Idioms that must NOT translate literally (kick the bucket, break a leg, …)
  - Phrasal verbs (put up with, take off, …)
  - German separable verbs, grammatical-gender-dependent meanings
  - Spanish ser/estar, por/para contexts
  - Japanese particles in context
- Each case has `{ captionWindow, hoveredSpan, targetLang, expectedSense, unacceptableTranslations }`.
- CI runs the golden set against the live Worker (dedicated staging deploy + staging KV) on every PR. Failures print the diff.
- Target: ≥90% pass rate. Manual review required when <100%; we accept <100% if failures are edge cases, but every regression must be explicitly acknowledged in PR review.

**Manual browser test (pre-merge):**
- Load the extension, open 3 TED talks (en), 1 German news video, 1 Spanish video.
- Hover 10 random words per video; check tooltip content against the transcript meaning.
- Select 3 phrases per video; confirm idiomatic translation.
- Navigate away and back; confirm cache hits are instant.
- Disable network; confirm error state.

## Performance targets

- **Cache hit tooltip render:** p50 < 50 ms, p95 < 150 ms.
- **Cache miss end-to-end (hover → tooltip rendered):** p50 < 2.0 s, p95 < 3.5 s. (Most of this is the Workers AI call; Gemma 4 on Workers AI is typically sub-second for ~500-token prompts.)
- **Pre-fetch sentence translation:** fire-and-forget; never blocks UI.
- **Worker cold start:** expected < 50 ms; not the critical path.

## Security + abuse

- Worker has no auth in MVP. Protection is rate-limiting + daily token budget.
- Rate limit: 60 req/min per IP (KV-backed token bucket).
- Daily budget: hard-capped token count across all requests (config in `wrangler.toml`). Hitting the cap returns 429 to all clients until midnight UTC.
- Workers AI API key is not exposed; all LLM calls go through the Worker's `env.AI` binding.
- CORS: Worker responds only to `Origin: chrome-extension://<our-id>`. Everything else → 403.

## Config surface

**Extension (`chrome.storage.sync`):**
- `targetLang`: IETF tag, default from `navigator.language`.
- `hoverDelayMs`: default 200, settable in popup (advanced section, optional for MVP).

**Extension (build-time, `DefinePlugin`):**
- `WORKER_URL`: staging vs prod Worker URL.
- `CACHE_SCHEMA_VERSION`: bumped in lockstep with Worker `PROMPT_VERSION` or `MODEL_BINDING` changes so the client's IndexedDB store is invalidated on release.

**Worker (`wrangler.toml` vars):**
- `MODEL_BINDING`: default `"@cf/google/gemma-4-26b-a4b-it"`.
- `PROMPT_VERSION`: default `"v1"`.
- `RATE_LIMIT_PER_MIN`: default `60`.
- `DAILY_TOKEN_BUDGET`: default `5_000_000` (≈$0.50/day at Gemma 4 input pricing; tune after a week of real usage).
- `ALLOWED_ORIGINS`: comma-sep list; includes the published extension ID and the local dev ID.

## Deployment

- Worker lives in `worker/` as a wrangler project. CI deploys to staging on every PR, to prod on merge to `main`.
- Staging and prod Workers each have their own KV namespace and their own daily budget.
- Worker URL is baked into the extension at build time via webpack `DefinePlugin` from `WORKER_URL` env var. Staging extension build points at staging Worker; release build at prod.

## Open questions (deferred, not blocking)

- **Source-language detection.** Phase 1 stores the caption track's `languageCode`; we can pass it as `sourceLang`. Good enough for MVP. Auto-generated captions sometimes mislabel; revisit if quality suffers.
- **Selection across caption boundaries.** Punted. Rare in practice; users can hover each caption separately.
- **Mobile / other browsers.** Not in scope.

## Scope gate (MVP ships when)

- Golden-set quality ≥ 90%.
- p50 cache-miss latency ≤ 2 s measured against prod Worker.
- Manual browser test passes on 5 videos covering 3 source languages.
- Rate-limit + daily budget enforced and tested.
- CORS locked to the extension ID.
