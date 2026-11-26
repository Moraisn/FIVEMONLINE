// Tokens partagés : packages/design-system/tokens.json (source unique, DESIGN_SYSTEM.md).
const tokens = require('../../../../../packages/design-system/tokens.json');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: tokens.color['ink-950'], 900: tokens.color['ink-900'], 700: tokens.color['ink-700'] },
        paper: tokens.color.paper,
        muted: tokens.color.muted,
        signal: tokens.color.signal,
        cash: tokens.color.cash,
        heat: tokens.color.heat,
        'police-red': tokens.color['police-red'],
        'police-blue': tokens.color['police-blue'],
        crew: 'var(--crew-accent)',
      },
      fontFamily: {
        display: [tokens.font.display, 'sans-serif'],
        sans: [tokens.font.text, 'sans-serif'],
        mono: [tokens.font.mono, 'monospace'],
      },
      borderRadius: { data: tokens.radius.data, card: tokens.radius.card },
      transitionTimingFunction: { fw: tokens.motion.easing },
    },
  },
  plugins: [],
};
