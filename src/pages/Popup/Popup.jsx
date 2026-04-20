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

const Row = styled('div')({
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

const Label = styled('label')({
  display: 'block',
  marginTop: '14px',
  fontSize: '13px',
  color: '#333',
  fontWeight: 500,
});

const Select = styled('select')({
  marginTop: '4px',
  padding: '6px 8px',
  fontSize: '13px',
  width: '100%',
  borderRadius: '6px',
  border: '1px solid #ccc',
});

const HelpText = styled('p')({
  marginTop: '14px',
  color: '#666',
  fontSize: '12px',
  lineHeight: 1.5,
});

const LANGUAGES = [
  ['en', 'English'],
  ['de', 'Deutsch'],
  ['es', 'Español'],
  ['fr', 'Français'],
  ['it', 'Italiano'],
  ['pt', 'Português'],
  ['nl', 'Nederlands'],
  ['sv', 'Svenska'],
  ['pl', 'Polski'],
  ['ru', 'Русский'],
  ['tr', 'Türkçe'],
  ['ja', '日本語'],
  ['zh', '中文'],
  ['ko', '한국어'],
  ['ar', 'العربية'],
];

export default function Popup({ popup }) {
  const [onYouTube, setOnYouTube] = useState(false);
  const [targetLang, setTargetLang] = useState('en');

  useEffect(() => {
    if (!popup) return;
    chrome.tabs.query({ currentWindow: true, active: true }, (tabs) => {
      const url = tabs[0]?.url || '';
      setOnYouTube(url.includes('youtube.com/watch'));
    });
    chrome.storage.sync.get({ targetLang: navigator.language?.split('-')[0] || 'en' }, (s) => {
      setTargetLang(s.targetLang);
    });
  }, []);

  const onChange = (e) => {
    const value = e.target.value;
    setTargetLang(value);
    chrome.storage.sync.set({ targetLang: value });
  };

  return (
    <ThemeProvider theme={theme}>
      <Header />
      <Body>
        <Row>
          <Dot active={String(onYouTube)} />
          <span>{onYouTube ? 'Active on this YouTube video' : 'Not on a YouTube watch page'}</span>
        </Row>
        <Label htmlFor="target-lang">Your native language</Label>
        <Select id="target-lang" value={targetLang} onChange={onChange}>
          {LANGUAGES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Select>
        <HelpText>
          Hover any word in the subtitles to translate. Hold and drag across words to translate a phrase.
          <br />
          Press <strong>C</strong> to toggle · <strong>Q/W</strong> to slow / speed up.
        </HelpText>
      </Body>
    </ThemeProvider>
  );
}
