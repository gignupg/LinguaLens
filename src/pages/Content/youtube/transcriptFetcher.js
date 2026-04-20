/**
 * Fetches the YouTube transcript by reusing the authenticated timedtext URL
 * that the YouTube player generates (which includes the required `pot` token).
 *
 * Strategy:
 *   - A module-level listener collects `CAPTION_URL_READY` pushes from the
 *     background as soon as the content script is injected, so we never miss
 *     a URL that arrives before the React tree mounts.
 *   - `fetchYouTubeTranscript` first asks the background (which persists
 *     captured URLs in chrome.storage.session, surviving SW suspension). If
 *     nothing is stored yet, it awaits a push — up to MAX_WAIT_MS so pre-roll
 *     ads still resolve cleanly.
 */

const MAX_WAIT_MS = 90000;

const pushedUrls = new Map();
const waiters = new Map();

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== 'CAPTION_URL_READY' || !msg.videoId || !msg.url) return;
  pushedUrls.set(msg.videoId, msg.url);
  const pending = waiters.get(msg.videoId);
  if (pending) {
    waiters.delete(msg.videoId);
    pending.forEach((resolve) => resolve(msg.url));
  }
});

export async function fetchYouTubeTranscript() {
  const videoId = new URLSearchParams(window.location.search).get('v');
  if (!videoId) throw new Error('No video ID found in URL');

  const captionUrl = await getCaptionUrl(videoId);
  if (!captionUrl) {
    throw new Error('No caption URL captured — YouTube player may not have loaded captions');
  }

  const response = await fetch(captionUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch transcript: ${response.status}`);
  }

  const text = await response.text();
  if (!text) throw new Error('Empty transcript response');

  const subs = captionUrl.includes('fmt=json3')
    ? parseJson3Transcript(text)
    : parseTranscriptXml(text);

  let languageCode = 'en';
  try {
    languageCode = new URL(captionUrl).searchParams.get('lang') || 'en';
  } catch {}

  return { subs, languageCode };
}

async function getCaptionUrl(videoId) {
  if (pushedUrls.has(videoId)) return pushedUrls.get(videoId);

  try {
    const { url } = await chrome.runtime.sendMessage({ type: 'GET_CAPTION_URL', videoId });
    if (url) return url;
  } catch (e) {}

  return new Promise((resolve) => {
    const existing = waiters.get(videoId) || [];
    let settled = false;

    const settle = (value) => {
      if (settled) return;
      settled = true;
      const list = waiters.get(videoId);
      if (list) {
        const next = list.filter((r) => r !== wrapped);
        if (next.length) waiters.set(videoId, next);
        else waiters.delete(videoId);
      }
      resolve(value);
    };

    const wrapped = (url) => settle(url);
    existing.push(wrapped);
    waiters.set(videoId, existing);

    setTimeout(() => settle(null), MAX_WAIT_MS);
  });
}

function parseJson3Transcript(jsonText) {
  try {
    const data = JSON.parse(jsonText);
    return (data.events || [])
      .filter((e) => e.segs && e.dDurationMs)
      .map((e) => ({
        start: e.tStartMs / 1000,
        end: (e.tStartMs + e.dDurationMs) / 1000,
        text: e.segs.map((s) => s.utf8 || '').join('').trim(),
      }))
      .filter((item) => item.text.length > 0);
  } catch (e) {
    return [];
  }
}

function parseTranscriptXml(xmlText) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');
  const textNodes = Array.from(doc.querySelectorAll('text'));

  return textNodes
    .map((node) => {
      const start = parseFloat(node.getAttribute('start') || '0');
      const dur = parseFloat(node.getAttribute('dur') || '0');
      const rawText = node.textContent || '';
      const text = decodeHtmlEntities(rawText.trim());
      return { start, end: start + dur, text };
    })
    .filter((item) => item.text.length > 0);
}

function decodeHtmlEntities(str) {
  const el = document.createElement('textarea');
  el.innerHTML = str;
  return el.value;
}
