// Every colour is a CSS variable from src/index.css, so light and dark mode share one set of classes.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const status = (name) => ({ DEFAULT: token(name), soft: token(`${name}-soft`), line: token(`${name}-line`) });

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: token('canvas'),
        surface: token('surface'),
        sunken: token('sunken'),
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        fg: token('fg'),
        muted: token('muted'),
        primary: { DEFAULT: token('primary'), hover: token('primary-hover'), light: token('primary-soft') },
        frame: { DEFAULT: token('frame'), hover: token('frame-hover'), text: token('frame-text') },
        success: status('success'),
        warning: status('warning'),
        danger: status('danger'),
        info: status('info'),
      },
      // Plum text needs a lighter shade than a plum button on a dark background.
      textColor: { primary: { DEFAULT: token('primary-text'), hover: token('primary-text') } },
      borderRadius: { card: 'var(--radius-card)', control: 'var(--radius-control)' },
      boxShadow: { raised: 'var(--shadow-raised)', overlay: 'var(--shadow-overlay)' },
      spacing: { shell: 'var(--shell-header)', sidebar: 'var(--shell-sidebar)' },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
