import React, { useEffect, useMemo, useRef, useState } from 'react';
import { styled } from '@material-ui/core/styles';
import { tokenize } from './tokenize';
import HoverTooltip from './HoverTooltip';

const HOVER_DWELL_MS = 80;

const WordSpan = styled('span')({
  cursor: 'pointer',
  padding: '0 1px',
  borderRadius: '2px',
  transition: 'background-color 80ms',
  '&:hover, &[data-active="true"]': {
    backgroundColor: 'rgba(100, 210, 200, 0.25)',
  },
});

const SelectedSpan = styled('span')({
  backgroundColor: 'rgba(100, 210, 200, 0.4)',
  padding: '0 1px',
  borderRadius: '2px',
});

export default function TokenizedSubtitle({
  caption,
  captionIdx,
  captionWindow,
  sourceLang,
  translationClient,
  onHover,
}) {
  const tokens = useMemo(() => tokenize(caption.text, sourceLang), [caption.text, sourceLang]);

  const [tooltipState, setTooltipState] = useState('idle');
  const [tooltipTranslation, setTooltipTranslation] = useState(null);
  const [tooltipError, setTooltipError] = useState(null);
  const [tooltipAnchor, setTooltipAnchor] = useState(null);
  const [selection, setSelection] = useState(null);

  const dwellTimerRef = useRef(null);
  const hideTimerRef = useRef(null);
  const activeRequestRef = useRef(0);
  const selectingRef = useRef(false);

  useEffect(() => {
    setTooltipState('idle');
    setTooltipTranslation(null);
    setTooltipError(null);
    setSelection(null);
    if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    activeRequestRef.current++;
  }, [captionIdx]);

  const requestTranslation = async (span, mode, anchorEl) => {
    const reqId = ++activeRequestRef.current;
    const tStart = performance.now();
    const rect = anchorEl.getBoundingClientRect();
    setTooltipAnchor({ x: rect.left + rect.width / 2, y: rect.top });
    setTooltipState('loading');
    setTooltipError(null);
    setTooltipTranslation(null);
    try {
      const result = await translationClient.translate({
        captionWindow,
        captionIdx,
        span,
        mode,
      });
      if (reqId !== activeRequestRef.current) return;
      setTooltipTranslation(result);
      setTooltipState('ready');
      const elapsed = performance.now() - tStart;
      console.log(
        `[LinguaLens] hover→ready ${elapsed.toFixed(0)}ms cached=${!!result.cached} mode=${mode}`
      );
    } catch (err) {
      if (reqId !== activeRequestRef.current) return;
      let msg = 'Translation unavailable';
      if (err.code === 'rate_limited') msg = 'Too many requests — try again shortly';
      setTooltipError(msg);
      setTooltipState('error');
    }
  };

  const handleEnter = (tokenIdx, e) => {
    const token = tokens[tokenIdx];
    if (!token.isWord) return;
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (selectingRef.current) {
      setSelection((prev) => {
        if (!prev) return { startCharIdx: token.startChar, endCharIdx: token.endChar };
        return {
          startCharIdx: Math.min(prev.startCharIdx, token.startChar),
          endCharIdx: Math.max(prev.endCharIdx, token.endChar),
        };
      });
      return;
    }
    if (onHover) onHover();
    const target = e.currentTarget;
    dwellTimerRef.current = setTimeout(() => {
      requestTranslation(
        { startChar: token.startChar, endChar: token.endChar },
        'word',
        target
      );
    }, HOVER_DWELL_MS);
  };

  const handleLeave = () => {
    if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (!selectingRef.current) {
      hideTimerRef.current = setTimeout(() => {
        hideTimerRef.current = null;
        setTooltipState('idle');
      }, 120);
    }
  };

  const handleDown = (tokenIdx) => {
    const token = tokens[tokenIdx];
    if (!token.isWord) return;
    selectingRef.current = true;
    setSelection({ startCharIdx: token.startChar, endCharIdx: token.endChar });
  };

  const handleUp = (_tokenIdx, e) => {
    if (!selectingRef.current) return;
    selectingRef.current = false;
    if (!selection) return;
    const { startCharIdx, endCharIdx } = selection;
    const anchorToken = tokens.find((t) => t.startChar === startCharIdx);
    if (anchorToken && endCharIdx - startCharIdx <= anchorToken.token.length) {
      requestTranslation(
        { startChar: startCharIdx, endChar: endCharIdx },
        'word',
        e.currentTarget
      );
    } else {
      requestTranslation(
        { startChar: startCharIdx, endChar: endCharIdx },
        'phrase',
        e.currentTarget
      );
    }
  };

  const isInSelection = (t) =>
    selection && t.startChar >= selection.startCharIdx && t.endChar <= selection.endCharIdx;

  return (
    <>
      <span>
        {tokens.map((t, i) => {
          if (!t.isWord) return <span key={i}>{t.token}</span>;
          const Comp = isInSelection(t) ? SelectedSpan : WordSpan;
          return (
            <Comp
              key={i}
              onMouseEnter={(e) => handleEnter(i, e)}
              onMouseLeave={handleLeave}
              onMouseDown={() => handleDown(i)}
              onMouseUp={(e) => handleUp(i, e)}
            >
              {t.token}
            </Comp>
          );
        })}
      </span>
      {tooltipState !== 'idle' && tooltipAnchor && (
        <HoverTooltip
          state={tooltipState}
          translation={tooltipTranslation}
          errorMessage={tooltipError}
          anchor={tooltipAnchor}
          onMouseEnter={() => {
            if (hideTimerRef.current) {
              clearTimeout(hideTimerRef.current);
              hideTimerRef.current = null;
            }
          }}
          onMouseLeave={handleLeave}
        />
      )}
    </>
  );
}
