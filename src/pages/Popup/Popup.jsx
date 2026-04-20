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
