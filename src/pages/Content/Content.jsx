import React, { useState, useEffect, useRef } from 'react';
import { render } from 'react-dom';
import Subtitles from './subtitles/Subtitles';
import { fetchYouTubeTranscript } from './youtube/transcriptFetcher';

export default function Content({ video, iconWrapper }) {
  const subsEnabledRef = useRef(true);
  const [subsEnabled, setSubsEnabled] = useState(true);
  const [speedDisplay, setSpeedDisplay] = useState(false);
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
