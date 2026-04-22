import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { styled } from '@material-ui/core/styles';

const Card = styled('div')({
  position: 'fixed',
  zIndex: 2147483647,
  minWidth: '180px',
  maxWidth: '360px',
  padding: '10px 12px',
  background: 'rgba(24, 24, 32, 0.96)',
  color: '#fff',
  borderRadius: '8px',
  fontFamily: 'sans-serif',
  fontSize: '14px',
  lineHeight: 1.4,
  boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
  pointerEvents: 'auto',
});

const Translation = styled('div')({
  fontWeight: 600,
  color: '#64d2c8',
  marginBottom: '2px',
});

const Lemma = styled('div')({
  fontSize: '12px',
  color: '#aaa',
  marginBottom: '6px',
});

const ExpandButton = styled('button')({
  background: 'none',
  border: 'none',
  color: '#64d2c8',
  cursor: 'pointer',
  padding: 0,
  fontSize: '12px',
  marginTop: '4px',
});

const Explanation = styled('div')({
  marginTop: '6px',
  paddingTop: '6px',
  borderTop: '1px solid rgba(255,255,255,0.1)',
  fontSize: '13px',
  color: '#ddd',
});

const ErrorText = styled('div')({
  color: '#ff6b6b',
  fontSize: '13px',
});

export default function HoverTooltip({ state, translation, errorMessage, anchor, onMouseEnter, onMouseLeave }) {
  const [expanded, setExpanded] = useState(false);
  const canExpand = Boolean(translation?.explanation || translation?.senseNote);

  const style = {
    left: `${anchor.x}px`,
    top: `${anchor.y}px`,
    transform: 'translate(-50%, -110%)',
  };

  let body;
  if (state === 'loading') {
    body = <div style={{ color: '#aaa' }}>Translating…</div>;
  } else if (state === 'error') {
    body = <ErrorText>{errorMessage || 'Translation unavailable'}</ErrorText>;
  } else if (translation) {
    body = (
      <>
        <Translation>{translation.translation}</Translation>
        {translation.lemma && (
          <Lemma>
            {translation.lemma}
            {translation.partOfSpeech ? ` · ${translation.partOfSpeech}` : ''}
          </Lemma>
        )}
        {canExpand && !expanded && (
          <ExpandButton onClick={() => setExpanded(true)}>Show more</ExpandButton>
        )}
        {expanded && (
          <Explanation>
            {translation.senseNote && <div><em>{translation.senseNote}</em></div>}
            {translation.explanation && <div>{translation.explanation}</div>}
          </Explanation>
        )}
      </>
    );
  }

  return createPortal(
    <Card style={style} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>{body}</Card>,
    document.body
  );
}
