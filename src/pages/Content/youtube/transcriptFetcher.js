/**
 * Fetches the YouTube transcript by reusing the authenticated timedtext URL
 * that the YouTube player generates (which includes the required `pot` token).
 *
 * The background script intercepts YouTube's own timedtext request via
 * chrome.webRequest.onBeforeRequest and stores the URL keyed by videoId.
 * We retrieve that URL here and fetch the transcript from it.
 *
 * Returns: Promise<Array<{start: number, end: number, text: string}>>
 * Throws if no captions are available or the URL cannot be captured.
 */

const MAX_RETRIES = 12;
const RETRY_DELAY_MS = 500;

export async function fetchYouTubeTranscript() {
  const videoId = new URLSearchParams(window.location.search).get('v');
  if (!videoId) throw new Error('No video ID found in URL');

  const captionUrl = await waitForCaptionUrl(videoId);
  if (!captionUrl) {
    throw new Error('No caption URL captured — YouTube player may not have loaded captions');
  }

  const response = await fetch(captionUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch transcript: ${response.status}`);
  }

  const text = await response.text();
  if (!text) throw new Error('Empty transcript response');

  if (captionUrl.includes('fmt=json3')) {
    return parseJson3Transcript(text);
  }
  return parseTranscriptXml(text);
}

async function waitForCaptionUrl(videoId) {
  for (let i = 0; i < MAX_RETRIES; i++) {
    try {
      const { url } = await chrome.runtime.sendMessage({ type: 'GET_CAPTION_URL', videoId });
      if (url) return url;
    } catch (e) {}
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
  }
  return null;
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
