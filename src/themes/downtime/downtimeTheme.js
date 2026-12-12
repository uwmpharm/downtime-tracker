// Neutral, with an indigo accent instead of near-black, so primary actions,
// focus rings and selected states stand out. Built with:
//   npx astryx theme build src/themes/downtime/downtimeTheme.js
import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

export const downtimeTheme = defineTheme({
  name: 'downtime',
  extends: neutralTheme,
  tokens: {
    // [light, dark]. Light indigo on white is 6.3:1; the dark-mode fill takes dark text.
    '--color-accent': ['#4f46e5', '#a5b4fc'],
    '--color-on-accent': ['#ffffff', '#111827'],
    '--color-accent-muted': ['#e0e7ff', '#312e81'],
    '--color-text-accent': ['#4338ca', '#c7d2fe'],
    '--color-icon-accent': ['#4f46e5', '#a5b4fc'],
  },
});
