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
