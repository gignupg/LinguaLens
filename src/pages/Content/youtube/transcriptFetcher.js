/**
 * Fetches and parses the YouTube transcript for the currently loaded video.
 *
 * Content scripts run in an isolated world and cannot access page-level JS
 * globals directly. However, DOM is shared — we CAN read script tag text
 * content and parse ytInitialPlayerResponse from it as JSON.
 *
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

  const response = await fetch(track.baseUrl + '&fmt=srv3');
  if (!response.ok) {
    throw new Error(`Failed to fetch transcript: ${response.status}`);
  }

  const xmlText = await response.text();
  return parseTranscriptXml(xmlText);
}

/**
 * Reads ytInitialPlayerResponse from the DOM's script tags.
 * Reading script tag textContent is allowed from the isolated world.
 * Uses brace-matching to correctly extract the full nested JSON object.
 */
function getPlayerResponse() {
  const scripts = document.querySelectorAll('script');
  const marker = 'ytInitialPlayerResponse = ';

  for (const script of scripts) {
    const text = script.textContent || '';
    if (!text.includes('ytInitialPlayerResponse')) continue;

    const start = text.indexOf(marker);
    if (start === -1) continue;

    const jsonStart = start + marker.length;
    if (text[jsonStart] !== '{') continue;

    const json = extractJson(text, jsonStart);
    if (json) return json;
  }
  return null;
}

/**
 * Extracts a complete JSON object from a string starting at `from`.
 * Uses brace/bracket/string tracking to find the matching closing brace.
 */
function extractJson(text, from) {
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = from; i < text.length; i++) {
    const c = text[i];

    if (escape) { escape = false; continue; }
    if (c === '\\' && inString) { escape = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (inString) continue;

    if (c === '{') depth++;
    if (c === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.substring(from, i + 1));
        } catch {
          return null;
        }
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
