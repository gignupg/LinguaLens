/**
 * Fetches and parses the YouTube transcript for the currently loaded video.
 * Returns: Promise<Array<{start: number, end: number, text: string}>>
 * Throws if no captions are available.
 */
export async function fetchYouTubeTranscript() {
  const playerResponse = getPlayerResponse();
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

function getPlayerResponse() {
  if (window.ytInitialPlayerResponse) {
    return window.ytInitialPlayerResponse;
  }

  // Fallback: read from script tag (for SPA navigation)
  const scripts = document.querySelectorAll('script');
  for (const script of scripts) {
    const text = script.textContent || '';
    const match = text.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});/s);
    if (match) {
      try {
        return JSON.parse(match[1]);
      } catch {
        // continue
      }
    }
  }
  return null;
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
