// Map from videoId -> full authenticated timedtext URL (includes pot token)
const captionUrls = new Map();

chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    try {
      const url = new URL(details.url);
      if (url.searchParams.has('pot')) {
        const videoId = url.searchParams.get('v');
        if (videoId) {
          captionUrls.set(videoId, details.url);
        }
      }
    } catch (e) {}
  },
  { urls: ['https://www.youtube.com/api/timedtext*'] }
);

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_CAPTION_URL') {
    sendResponse({ url: captionUrls.get(msg.videoId) || null });
    return;
  }
  if (msg.link) {
    chrome.tabs.create({ active: true, url: msg.link });
  }
});
