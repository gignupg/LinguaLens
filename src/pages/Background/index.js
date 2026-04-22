// YouTube's timedtext endpoint requires a short-lived `pot` token that only
// the player itself mints. We capture the authenticated URL via webRequest,
// persist it in chrome.storage.session (survives service-worker suspension
// within the browser session), and push it to the origin tab so the content
// script can react immediately without polling.

const STORAGE_PREFIX = 'caption:';

chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    try {
      const url = new URL(details.url);
      if (!url.searchParams.has('pot')) return;
      const videoId = url.searchParams.get('v');
      if (!videoId) return;

      chrome.storage.session.set({ [STORAGE_PREFIX + videoId]: details.url });

      if (details.tabId > 0) {
        chrome.tabs
          .sendMessage(details.tabId, {
            type: 'CAPTION_URL_READY',
            videoId,
            url: details.url,
          })
          .catch(() => {});
      }
    } catch (e) {}
  },
  { urls: ['https://www.youtube.com/api/timedtext*'] }
);

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_CAPTION_URL') {
    const key = STORAGE_PREFIX + msg.videoId;
    chrome.storage.session.get(key).then((data) => {
      sendResponse({ url: data[key] || null });
    });
    return true;
  }
  if (msg.type === 'TRANSLATE_PRECONNECT') {
    // Fire an OPTIONS preflight to warm the TCP+TLS connection in the SW's
    // HTTP pool. Cloudflare caches the preflight per ACAO max-age (86400s),
    // so the subsequent POST /translate skips the preflight too.
    fetch(msg.url, {
      method: 'OPTIONS',
      headers: {
        'Origin': chrome.runtime.getURL('').replace(/\/$/, ''),
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    }).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }
  if (msg.type === 'TRANSLATE_FETCH') {
    const tSend = Date.now();
    fetch(msg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: msg.body,
    })
      .then(async (res) => {
        const text = await res.text();
        sendResponse({
          status: res.status,
          body: text,
          serverTiming: res.headers.get('Server-Timing') || '',
          swRtt: Date.now() - tSend,
        });
      })
      .catch((err) => sendResponse({ status: 0, body: '', error: String(err) }));
    return true;
  }
  if (msg.link) {
    chrome.tabs.create({ active: true, url: msg.link });
  }
});
