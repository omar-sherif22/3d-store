import { createRoot } from 'react-dom/client';
import { Theme, defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@fontsource-variable/radio-canada-big/index.css';
import '@fontsource-variable/radio-canada/index.css';
import './style.css';
import App from './App.jsx';

// Astryx components wearing the Grid tokens from tokens.css
const theme = defineTheme({
  name: 'fitting-room',
  extends: neutralTheme,
  tokens: {
    '--color-accent': 'var(--color-ink)', '--color-on-accent': 'var(--color-paper)',
    '--color-text-primary': 'var(--color-ink)', '--color-text-secondary': 'var(--color-muted)',
    '--color-background-body': 'var(--color-paper)', '--color-background-surface': 'var(--color-paper)', '--color-background-card': 'var(--color-paper)',
    '--color-border': 'var(--color-rule)', '--color-border-control': 'var(--color-muted)',
    '--font-family-body': 'var(--font-body)', '--font-family-heading': 'var(--font-display)',
    '--radius-element': 'var(--radius-control)', '--radius-inner': '8px', '--radius-container': 'var(--radius-card)', '--radius-page': 'var(--radius-card)',
    '--size-element-lg': '48px',
  },
  components: {
    'segmented-control': { base: { backgroundColor: 'var(--color-paper-2)' } },
    'segmented-control-item': { selected: { backgroundColor: 'var(--color-ink)', color: 'var(--color-paper)' } },
  },
});

createRoot(document.getElementById('root')).render(<Theme theme={theme} mode="light"><App /></Theme>);
