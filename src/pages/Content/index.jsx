import React from 'react';
import { render } from 'react-dom';
import Content from './Content';
import videoPlayerDetector from './videoPlayerDetector/videoPlayerDetector';

let injected = false;

function tryInject() {
  if (injected) return;
  if (!window.location.pathname.startsWith('/watch')) return;

  const video = videoPlayerDetector('video');
  const container = videoPlayerDetector('container');
  const iconWrapper = videoPlayerDetector('iconWrapper');

  if (video && container) {
    injected = true;
    const videoId = new URLSearchParams(window.location.search).get('v') || window.location.href;
    render(<Content key={videoId} video={video} iconWrapper={iconWrapper} />, container);
  }
}

// Try immediately (handles initial page load)
tryInject();

// YouTube is a SPA — re-try on navigation events
document.addEventListener('yt-navigate-finish', () => {
  injected = false;
  setTimeout(tryInject, 1000);
});

// Fallback: also respond to popup activation messages
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (msg.activation) {
    tryInject();
    sendResponse(injected);
  }
});
