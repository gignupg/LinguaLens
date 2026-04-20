/**
 * Fetches and parses the YouTube transcript for the currently loaded video.
 *
 * Content scripts run in an isolated world and cannot access page-level JS
 * variables like ytInitialPlayerResponse directly. We bridge this by injecting
 * a tiny <script> tag that runs in the main world and dispatches the data
 * back via a CustomEvent.
 *
 * Returns: Promise<Array<{start: number, end: number, text: string}>>
 * Throws if no captions are available.
 */
export async function fetchYouTubeTranscript() {
  const playerResponse = await getPlayerResponse();
  if (!playerResponse) {
    throw new Error('ytInitialPlayerResponse not found on this page.');
  }

  const trackList =
    playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;

  if (!trackList || trackList.length === 0) {
    throw new Error('No caption tracks available for this video.');
  }

  // Prefer English, fall back to first available track
  const track =
    trackList.find((t) => t.languageCode === 'en') || trackList[0];

  const baseUrl = track.baseUrl;

  const response = await fetch(baseUrl + '&fmt=srv3');
  if (!response.ok) {
    throw new Error(`Failed to fetch transcript: ${response.status}`);
  }

  const xmlText = await response.text();
  return parseTranscriptXml(xmlText);
}

/**
 * Reads ytInitialPlayerResponse from the main world by injecting a script tag.
 * This is the standard pattern for content scripts to access page-level globals.
 */
function getPlayerResponse() {
  return new Promise((resolve) => {
    const eventName = '__linguaLensPlayerResponse';

    const handler = (e) => {
      window.removeEventListener(eventName, handler);
      resolve(e.detail || null);
    };
    window.addEventListener(eventName, handler);

    const script = document.createElement('script');
    script.textContent = `
      (function() {
        var data = window.ytInitialPlayerResponse || null;
        window.dispatchEvent(new CustomEvent('${eventName}', { detail: data }));
      })();
    `;
    document.documentElement.appendChild(script);
    script.remove();

    // Safety timeout: resolve null if event never fires
    setTimeout(() => {
      window.removeEventListener(eventName, handler);
      resolve(null);
    }, 3000);
  });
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
