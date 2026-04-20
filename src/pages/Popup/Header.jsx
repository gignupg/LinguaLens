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
