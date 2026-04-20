# LinguaLens Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the Movie-Subtitles Chrome extension base into LinguaLens — a YouTube-only language learning extension that auto-fetches YouTube's built-in subtitles and displays them as a clean overlay with no manual upload required.

**Architecture:** A Chrome content script auto-injects on YouTube watch pages, detects the video player, fetches the transcript from YouTube's internal caption API, parses the timed XML into subtitle objects, and renders them using the existing subtitle display component. A new `transcriptFetcher.js` module handles all YouTube API interaction. The popup is simplified to a status/branding view.

**Tech Stack:** React 17, Material UI v4, Webpack, Babel, Chrome Extension Manifest v3, JavaScript/TypeScript mix (existing pattern)

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/pages/Content/youtube/transcriptFetcher.js` | Fetch + parse YouTube transcript into `{start, end, text}[]` |
| Modify | `src/manifest.json` | Rename to LinguaLens, update icons, restrict to youtube.com |
| Modify | `src/pages/Content/videoPlayerDetector/sites.ts` | YouTube only |
| Modify | `src/pages/Content/videoPlayerDetector/elementPosition.ts` | YouTube only |
| Modify | `src/pages/Content/videoPlayerDetector/updateSite.ts` | Remove Amazon special-casing |
| Modify | `src/pages/Content/index.jsx` | Auto-inject on YouTube (no popup activation needed) |
| Modify | `src/pages/Content/Content.jsx` | Auto-load transcript on mount, swap icon |
| Modify | `src/pages/Popup/Popup.jsx` | Simplified LinguaLens status popup |
| Modify | `src/pages/Popup/Header.jsx` | LinguaLens branding |
| Create | `src/assets/img/lingua-lens-16.png` | 16px icon |
| Create | `src/assets/img/lingua-lens-48.png` | 48px icon |
| Create | `src/assets/img/lingua-lens-128.png` | 128px icon |
| Create | `src/assets/img/lingua-lens-24.png` | 24px in-player icon |
| Delete | `src/pages/Popup/SubtitleSettings/Upload.jsx` | No longer needed |

Files NOT modified: `subtitles/Subtitles.jsx`, `subtitles/timeUpdate.js`, `subtitles/processSubtitles.js`, `subtitles/synchronize.js`, `subtitles/timeInSeconds.js`, `videoPlayerDetector/videoPlayerDetector.ts`, `videoPlayerDetector/attachIconWrapper.ts`, `videoPlayerDetector/attachContainer.ts`

---

## Task 1: Rebrand — manifest, package.json, icons

**Files:**
- Modify: `src/manifest.json`
- Modify: `package.json`
- Create: `src/assets/img/lingua-lens-16.png` (via Python script)
- Create: `src/assets/img/lingua-lens-24.png`
- Create: `src/assets/img/lingua-lens-48.png`
- Create: `src/assets/img/lingua-lens-128.png`

- [ ] **Step 1: Generate icons using Python**

```bash
python3 - << 'EOF'
from PIL import Image, ImageDraw
import os

os.makedirs('src/assets/img', exist_ok=True)

def make_icon(size):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # Dark background circle
    margin = size // 8
    draw.ellipse([margin, margin, size - margin, size - margin], fill=(30, 30, 46, 255))
    
    # Lens circle (teal/cyan)
    lm = size // 4
    lr = size // 2
    draw.ellipse([lm, lm, lm + lr, lm + lr], outline=(100, 210, 200, 255), width=max(1, size // 16))
    
    # Handle line (bottom-right)
    hstart = lm + lr - size // 10
    draw.line([hstart, hstart, size - margin, size - margin], fill=(100, 210, 200, 255), width=max(1, size // 14))
    
    return img

for size in [16, 24, 48, 128]:
    img = make_icon(size)
    img.save(f'src/assets/img/lingua-lens-{size}.png')
    print(f'Created lingua-lens-{size}.png')
EOF
```

If PIL is not available, install it first: `pip3 install pillow`

- [ ] **Step 2: Update manifest.json**

Replace the entire contents of `src/manifest.json` with:

```json
{
  "name": "LinguaLens",
  "version": "0.1.0",
  "description": "Learn languages on YouTube — auto-fetches subtitles so you can follow along, slow down, and study while you watch.",
  "manifest_version": 3,
  "background": { "service_worker": "background.bundle.js" },
  "action": {
    "default_popup": "popup.html",
    "default_icon": "lingua-lens-48.png"
  },
  "icons": {
    "16": "lingua-lens-16.png",
    "48": "lingua-lens-48.png",
    "128": "lingua-lens-128.png"
  },
  "permissions": ["storage", "activeTab"],
  "content_scripts": [
    {
      "matches": ["https://www.youtube.com/*"],
      "js": ["contentScript.bundle.js"],
      "all_frames": false
    }
  ],
  "web_accessible_resources": [
    {
      "resources": ["*.png"],
      "matches": ["https://www.youtube.com/*"]
    }
  ]
}
```

- [ ] **Step 3: Update package.json name**

In `package.json`, change:
```json
"name": "movie-subtitles",
```
to:
```json
"name": "lingua-lens",
```

- [ ] **Step 4: Commit**

```bash
git add src/manifest.json package.json src/assets/img/lingua-lens-*.png
git commit -m "feat: rebrand to LinguaLens, generate icons"
```

---

## Task 2: Strip to YouTube only

**Files:**
- Modify: `src/pages/Content/videoPlayerDetector/sites.ts`
- Modify: `src/pages/Content/videoPlayerDetector/elementPosition.ts`
- Modify: `src/pages/Content/videoPlayerDetector/updateSite.ts`

- [ ] **Step 1: Replace sites.ts**

```typescript
const sites = {
  youtube: 'www.youtube.com',
  default: 'default',
};

export default sites;
```

- [ ] **Step 2: Replace elementPosition.ts**

```typescript
import s from './sites'

interface VideoPlayer {
  [site: string]: PlayerElement
}

export interface PlayerElement {
  video: ElementInfo,
  container: ElementInfo,
  iconWrapper: IconInfo | null,
}

interface ElementInfo {
  selector: string,
  index: number,
}

interface IconInfo extends ElementInfo {
  spacing: string,
}

const elementPosition: VideoPlayer = {
  [s.youtube]: {
    video: { selector: 'video', index: 0 },
    container: { selector: '#movie_player', index: 0 },
    iconWrapper: { selector: '.ytp-right-controls', index: 0, spacing: '0 8px' },
  },
  [s.default]: {
    video: { selector: 'video', index: 0 },
    container: { selector: 'video', index: 0 },
    iconWrapper: null,
  },
};

export default elementPosition;
```

- [ ] **Step 3: Replace updateSite.ts**

```typescript
import elementPosition from './elementPosition'

export default function updateSite(site: string, _element: string) {
  if (elementPosition[site]) {
    return site;
  }
  return 'default';
}
```

- [ ] **Step 4: Commit**

```bash
git add src/pages/Content/videoPlayerDetector/sites.ts \
        src/pages/Content/videoPlayerDetector/elementPosition.ts \
        src/pages/Content/videoPlayerDetector/updateSite.ts
git commit -m "feat: restrict to YouTube only, remove other sites"
```

---

## Task 3: YouTube transcript fetcher

**Files:**
- Create: `src/pages/Content/youtube/transcriptFetcher.js`

The YouTube page exposes `ytInitialPlayerResponse` as a global. Its `captions.playerCaptionsTracklistRenderer.captionTracks` array contains URLs to timed-text XML files. Each XML entry looks like `<text start="1.23" dur="2.45">Hello world</text>`.

- [ ] **Step 1: Create the fetcher module**

Create `src/pages/Content/youtube/transcriptFetcher.js`:

```javascript
/**
 * Fetches and parses the YouTube auto-generated (or manual) transcript
 * for the currently loaded video.
 *
 * Returns: Promise<Array<{start: number, end: number, text: string}>>
 * Throws if no captions are available.
 */
export async function fetchYouTubeTranscript() {
  // 1. Read caption tracks from the page's global player response
  const playerResponse = getPlayerResponse();
  if (!playerResponse) {
    throw new Error('ytInitialPlayerResponse not found on this page.');
  }

  const trackList =
    playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;

  if (!trackList || trackList.length === 0) {
    throw new Error('No caption tracks available for this video.');
  }

  // 2. Prefer English, fall back to first available track
  const track =
    trackList.find((t) => t.languageCode === 'en') || trackList[0];

  const baseUrl = track.baseUrl;

  // 3. Fetch the timed-text XML
  const response = await fetch(baseUrl + '&fmt=srv3');
  if (!response.ok) {
    throw new Error(`Failed to fetch transcript: ${response.status}`);
  }

  const xmlText = await response.text();

  // 4. Parse XML into subtitle objects
  return parseTranscriptXml(xmlText);
}

function getPlayerResponse() {
  // ytInitialPlayerResponse is set by YouTube before the page finishes loading
  if (window.ytInitialPlayerResponse) {
    return window.ytInitialPlayerResponse;
  }

  // Fallback: try to read from a script tag (for SPAs after navigation)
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
      // Decode HTML entities (YouTube encodes & as &amp; etc.)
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
```

- [ ] **Step 2: Commit**

```bash
git add src/pages/Content/youtube/transcriptFetcher.js
git commit -m "feat: add YouTube transcript fetcher"
```

---

## Task 4: Auto-inject content script on YouTube

The original `index.jsx` waits for a `msg.activation` message from the popup. For LinguaLens, we want to auto-inject as soon as the user is on a YouTube watch page — no popup click needed.

**Files:**
- Modify: `src/pages/Content/index.jsx`

- [ ] **Step 1: Replace index.jsx**

```jsx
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
    render(<Content video={video} iconWrapper={iconWrapper} />, container);
  }
}

// Try immediately (handles initial page load)
tryInject();

// YouTube is a SPA — re-try on navigation events
document.addEventListener('yt-navigate-finish', () => {
  injected = false;
  setTimeout(tryInject, 1000); // give YouTube time to render the player
});

// Fallback: also respond to popup activation messages (keeps popup useful)
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (msg.activation) {
    tryInject();
    sendResponse(injected);
  }
});
```

- [ ] **Step 2: Commit**

```bash
git add src/pages/Content/index.jsx
git commit -m "feat: auto-inject on YouTube watch pages, handle SPA navigation"
```

---

## Task 5: Auto-load transcript in Content component

**Files:**
- Modify: `src/pages/Content/Content.jsx`

The existing `Content.jsx` renders a `Subtitles` component that expects subtitle data loaded via file upload. We'll auto-fetch the YouTube transcript on mount and pass it to `Subtitles` via the same `subsRef`/`setSubs` mechanism that `processSubtitles` uses.

Looking at `Subtitles.jsx`, it receives `video`, `subsEnabled`, `speedDisplay`, `netflix`, `disney`, and `editRef`. Internally it manages `subs` state via `subsRef` and `setSubs`. Since we can't directly call `setSubs` from outside, we'll pass an `autoSubs` prop that `Subtitles` applies on mount.

**Strategy:** Pass fetched subtitles as an `initialSubs` prop to `Subtitles`. We'll add that prop acceptance to `Subtitles.jsx` in Task 6.

- [ ] **Step 1: Replace Content.jsx**

```jsx
import React, { useState, useEffect, useRef } from 'react';
import { render } from 'react-dom';
import Subtitles from './subtitles/Subtitles';
import { fetchYouTubeTranscript } from './youtube/transcriptFetcher';

export default function Content({ video, iconWrapper }) {
  const subsEnabledRef = useRef(true);
  const [subsEnabled, setSubsEnabled] = useState(true);
  const [speedDisplay, setSpeedDisplay] = useState(false);
  const [iconVisible, setIconVisible] = useState(true);
  const [initialSubs, setInitialSubs] = useState(null);
  const [transcriptError, setTranscriptError] = useState(null);
  const speedRef = useRef(0);
  const editRef = useRef(false);

  // Auto-fetch transcript on mount
  useEffect(() => {
    fetchYouTubeTranscript()
      .then((subs) => setInitialSubs(subs))
      .catch((err) => {
        console.warn('[LinguaLens] Transcript fetch failed:', err.message);
        setTranscriptError(err.message);
      });
  }, []);

  // Render icon into YouTube player controls
  useEffect(() => {
    if (!iconWrapper) return;

    render(
      <img
        onClick={() => {
          subsEnabledRef.current = !subsEnabledRef.current;
          setSubsEnabled(subsEnabledRef.current);
        }}
        src={chrome.runtime.getURL('lingua-lens-24.png')}
        alt="LinguaLens"
        title="LinguaLens — toggle subtitles"
        style={{ cursor: 'pointer', width: '24px', height: '24px', opacity: subsEnabled ? 1 : 0.5 }}
      />,
      iconWrapper
    );
  }, [subsEnabled]);

  // Keyboard shortcuts
  useEffect(() => {
    document.addEventListener('keydown', (event) => {
      const tag = event.target.nodeName;
      const id = event.target.id;
      if (tag === 'INPUT' || id === 'contenteditable-root') return;

      const key = event.key.toLowerCase();
      if (key === 'c') {
        subsEnabledRef.current = !subsEnabledRef.current;
        setSubsEnabled(subsEnabledRef.current);
        event.preventDefault();
        event.stopPropagation();
      } else if (key === 'q') {
        video.playbackRate = Number((video.playbackRate - 0.25).toFixed(2));
        setSpeedDisplay(video.playbackRate);
        speedRef.current++;
        setTimeout(() => { speedRef.current--; if (!speedRef.current) setSpeedDisplay(false); }, 2000);
        event.preventDefault();
        event.stopPropagation();
      } else if (key === 'w') {
        video.playbackRate = Number((video.playbackRate + 0.25).toFixed(2));
        setSpeedDisplay(video.playbackRate);
        speedRef.current++;
        setTimeout(() => { speedRef.current--; if (!speedRef.current) setSpeedDisplay(false); }, 2000);
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
  }, []);

  return (
    <Subtitles
      video={video}
      subsEnabled={subsEnabled}
      speedDisplay={speedDisplay}
      initialSubs={initialSubs}
      transcriptError={transcriptError}
      editRef={editRef}
      netflix={false}
      disney={false}
    />
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/pages/Content/Content.jsx
git commit -m "feat: auto-fetch YouTube transcript on mount, toggle icon"
```

---

## Task 6: Wire initialSubs into Subtitles component

**Files:**
- Modify: `src/pages/Content/subtitles/Subtitles.jsx`

`Subtitles.jsx` currently expects subtitles to be loaded via a file-upload drag event. We add an `initialSubs` prop: if provided, it bypasses the upload and pre-populates `subsRef` and `subs` state.

- [ ] **Step 1: Add initialSubs prop to Subtitles**

At the top of `Subtitles.jsx`, find where `subsRef` and `subs` state are declared (approximately lines 55–60). Add the `initialSubs` prop and a `useEffect` to load it:

Find this block (after the `const useStyles` and styled component definitions, inside the `Subtitles` function):

```jsx
export default function Subtitles({ video, subsEnabled, speedDisplay, netflix, disney, editRef }) {
  const classes = useStyles({ fontSize: display.fontSize + 'px' });
  const subsRef = useRef(null);
  const [subs, setSubs] = useState(null);
  const [pos, setPos] = useState(0);
```

Replace with:

```jsx
export default function Subtitles({ video, subsEnabled, speedDisplay, netflix, disney, editRef, initialSubs, transcriptError }) {
  const classes = useStyles({ fontSize: display.fontSize + 'px' });
  const subsRef = useRef(null);
  const [subs, setSubs] = useState(null);
  const [pos, setPos] = useState(0);

  // Load auto-fetched transcript when provided
  useEffect(() => {
    if (initialSubs && initialSubs.length > 0) {
      subsRef.current = initialSubs;
      setSubs(initialSubs);
      setPos(0);
    }
  }, [initialSubs]);
```

- [ ] **Step 2: Show transcript error in place of "No subtitles loaded"**

Find the line that renders the status text when no subtitles are loaded. It will be something like:

```jsx
<span style={{ color: subtitles.color[statusColor] }}>{statusText}</span>
```

Immediately before or after the `statusText` declaration block, add:

```jsx
// Show fetch error if transcript loading failed
if (transcriptError && !subs) {
  statusText = `No captions available for this video`;
  statusColor = 'error';
}
```

- [ ] **Step 3: Commit**

```bash
git add src/pages/Content/subtitles/Subtitles.jsx
git commit -m "feat: accept auto-fetched initialSubs in Subtitles component"
```

---

## Task 7: Simplify the popup

**Files:**
- Modify: `src/pages/Popup/Header.jsx`
- Modify: `src/pages/Popup/Popup.jsx`

The popup no longer needs subtitle upload, sync controls, or shortcuts UI. Replace it with a minimal status popup.

- [ ] **Step 1: Replace Header.jsx**

```jsx
import React from 'react';
import { styled } from '@material-ui/core/styles';

const HeaderBar = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  padding: '14px 16px 10px',
  borderBottom: '1px solid #eee',
});

const Logo = styled('img')({
  width: '28px',
  height: '28px',
});

const Title = styled('span')({
  fontWeight: 700,
  fontSize: '16px',
  color: '#1a1a2e',
  letterSpacing: '-0.3px',
});

export default function Header() {
  return (
    <HeaderBar>
      <Logo src={chrome.runtime.getURL('lingua-lens-48.png')} alt="LinguaLens" />
      <Title>LinguaLens</Title>
    </HeaderBar>
  );
}
```

- [ ] **Step 2: Replace Popup.jsx**

```jsx
import React, { useState, useEffect } from 'react';
import { createMuiTheme, ThemeProvider } from '@material-ui/core/styles';
import Header from './Header';
import { styled } from '@material-ui/core/styles';

const theme = createMuiTheme({
  palette: { primary: { main: '#64d2c8' } },
});

const Body = styled('div')({
  padding: '16px',
  fontFamily: 'sans-serif',
  fontSize: '14px',
  color: '#333',
  minWidth: '280px',
});

const StatusRow = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  marginTop: '8px',
});

const Dot = styled('span')(({ active }) => ({
  width: '8px',
  height: '8px',
  borderRadius: '50%',
  backgroundColor: active === 'true' ? '#4caf50' : '#bbb',
  flexShrink: 0,
}));

const HelpText = styled('p')({
  marginTop: '14px',
  color: '#666',
  fontSize: '12px',
  lineHeight: 1.5,
});

export default function Popup({ popup }) {
  const [onYouTube, setOnYouTube] = useState(false);

  useEffect(() => {
    if (!popup) return;
    chrome.tabs.query({ currentWindow: true, active: true }, (tabs) => {
      const url = tabs[0]?.url || '';
      setOnYouTube(url.includes('youtube.com/watch'));
    });
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <Header />
      <Body>
        <StatusRow>
          <Dot active={String(onYouTube)} />
          <span>{onYouTube ? 'Active on this YouTube video' : 'Not on a YouTube watch page'}</span>
        </StatusRow>
        <HelpText>
          LinguaLens auto-loads subtitles when you open a YouTube video.
          Press <strong>C</strong> to toggle subtitles · <strong>Q/W</strong> to slow down / speed up.
        </HelpText>
      </Body>
    </ThemeProvider>
  );
}
```

- [ ] **Step 3: Update Popup/index.jsx to remove storage lookup**

Replace the entire `src/pages/Popup/index.jsx` with:

```jsx
import React from 'react';
import { render } from 'react-dom';
import Popup from './Popup';
import './index.css';

render(
  <Popup popup={true} />,
  window.document.querySelector('#app-container')
);

if (module.hot) module.hot.accept();
```

- [ ] **Step 4: Commit**

```bash
git add src/pages/Popup/Header.jsx src/pages/Popup/Popup.jsx src/pages/Popup/index.jsx
git commit -m "feat: simplify popup to LinguaLens status view"
```

---

## Task 8: Install dependencies and build

- [ ] **Step 1: Install dependencies**

```bash
npm install
```

Expected: finishes without errors (may show deprecation warnings for older packages — ignore them).

- [ ] **Step 2: Build the extension**

```bash
npm run build
```

Expected: A `build/` directory is created containing `popup.html`, `contentScript.bundle.js`, `background.bundle.js`, and the icon PNGs.

If build fails with TypeScript errors in `updateSite.ts` (the `_element` unused param), add `// @ts-ignore` above the function signature or change the param to just omit it.

- [ ] **Step 3: Copy icons into build**

The build script may not copy the new icons automatically. Check:

```bash
ls build/ | grep lingua
```

If missing, copy manually:

```bash
cp src/assets/img/lingua-lens-*.png build/
```

- [ ] **Step 4: Commit build config fix if needed**

Check `utils/build.js` — it likely copies `src/assets/img/*.png` into `build/`. If the glob already covers `lingua-lens-*.png`, nothing to do. If it only copies specific filenames, add the new ones.

```bash
git add -A
git commit -m "build: ensure LinguaLens icons are included in build output"
```

---

## Task 9: Load and test in Chrome

- [ ] **Step 1: Open Chrome extension manager**

Navigate to `chrome://extensions` in Chrome. Enable **Developer mode** (top-right toggle).

- [ ] **Step 2: Load the unpacked extension**

Click **Load unpacked** and select the `build/` directory inside `~/Developer/LinguaLens`.

Expected: LinguaLens appears in the extension list with the lens icon.

- [ ] **Step 3: Test on a YouTube video with captions**

Open a YouTube video that has captions enabled (most popular English videos do). Good test videos:
- Any TED Talk (reliable captions)
- A video with the CC button visible in the YouTube player

Expected: Subtitles appear automatically in the overlay at the bottom of the video player. The LinguaLens icon appears in the YouTube player's right controls.

- [ ] **Step 4: Verify toggle works**

Click the LinguaLens icon in the player controls — subtitles should hide/show. Press **C** key — same toggle. Press **Q** — playback slows by 0.25x. Press **W** — speeds up.

- [ ] **Step 5: Test on video without captions**

Open a video with no captions. The subtitle area should show nothing (graceful silence), not an error overlay.

- [ ] **Step 6: Test SPA navigation**

Start on YouTube homepage, click a video. Subtitles should load. Navigate to another video. Subtitles should reload for the new video.

- [ ] **Step 7: Push final state**

```bash
git push origin main
```

---

## Known Limitations (Phase 1)

- `ytInitialPlayerResponse` is available on initial page load but may be stale after SPA navigation. The `yt-navigate-finish` event re-triggers injection, but the global may need re-reading from a fresh script tag. Monitor console for `[LinguaLens] Transcript fetch failed` warnings.
- YouTube's caption XML format (`fmt=srv3`) has changed before. If parsing returns empty, try removing `&fmt=srv3` from the URL to fall back to default format.
- Auto-generated captions may have lower quality than manual ones. The fetcher prefers `languageCode === 'en'` but doesn't distinguish between auto-generated and manual tracks yet.
