// UW Medicine brand on top of Astryx Neutral (brand.uwmedicine.org):
// - Accent: UW Medicine Purple #32006E (buttons, focus rings, selection);
//   accent text #5D348B, the uwmedicine.org H1 color.
// - Body text dark gray #333D47; muted sections light gray #F5F5F5.
// - Warnings use UW Medicine Gold #FFC700 (red stays reserved for alerts).
// - Campus colors use brand families and their tints: blue (Harborview),
//   UW Purple tints (Montlake), teal (Northwest).
// - Encode Sans for headings, Open Sans for body (loaded in src/main.jsx).
// Every text/background pairing below meets WCAG AA (4.5:1).
// Rebuild after editing: npx astryx theme build src/themes/downtime/downtimeTheme.js
import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

const fallbacks = '-apple-system, "Segoe UI", Roboto, sans-serif';

export const downtimeTheme = defineTheme({
  name: 'downtime',
  extends: neutralTheme,
  typography: {
    heading: { family: 'Encode Sans', fallbacks },
    body: { family: 'Open Sans', fallbacks },
  },
  tokens: {
    // [light, dark]
    // Purple: white on #32006E is 15.4:1. Dark mode uses the 40% tint with dark text.
    '--color-accent': ['#32006E', '#AE95C4'],
    '--color-on-accent': ['#FFFFFF', '#1A0038'],
    '--color-accent-muted': ['#D6C8E1', '#3E1E66'],
    '--color-text-accent': ['#5D348B', '#D6C8E1'],
    '--color-icon-accent': ['#5D348B', '#AE95C4'],

    '--color-text-primary': ['#333D47', '#F1F1F1'],
    '--color-background-muted': ['#F5F5F5', '#1B1B1B'],

    // Gold for the "not exported" warning (#333D47 on #FFF4CC is 10.0:1).
    '--color-warning': ['#FFC700', '#FFC700'],
    '--color-warning-muted': ['#FFF4CC', '#4A3B00'],
    '--color-background-yellow': ['#FFF4CC', '#4A3B00'],

    // Harborview: brand blue #2C6ACE; text #21509C on the 20% tint is 5.9:1.
    '--color-background-blue': ['#D5E1F5', '#1F3557'],
    '--color-border-blue': ['#ABC3EB', '#5688D8'],
    '--color-text-blue': ['#21509C', '#D5E1F5'],
    '--color-icon-blue': ['#2C6ACE', '#ABC3EB'],

    // Montlake: UW Medicine Purple family, matching the accent and title.
    // #32006E text on its 20% tint #D6CCE2 is 10:1; #5D348B icons 5.8:1.
    '--color-background-purple': ['#D6CCE2', '#2A1548'],
    '--color-border-purple': ['#AD99C5', '#8B6FB0'],
    '--color-text-purple': ['#32006E', '#D6CCE2'],
    '--color-icon-purple': ['#5D348B', '#AD99C5'],

    // Northwest: teal #008995. Its text uses brand dark gray, since teal on
    // its own tint is too light for small text (#333D47 on #CCE7EA is 8.5:1).
    '--color-background-teal': ['#CCE7EA', '#0F3A3E'],
    '--color-border-teal': ['#99D0D5', '#33A1AA'],
    '--color-text-teal': ['#333D47', '#CCE7EA'],
    '--color-icon-teal': ['#008995', '#99D0D5'],
  },
});
