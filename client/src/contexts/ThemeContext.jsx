import React, { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext(null);
const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)');

const readChoice = () => {
  try {
    const saved = localStorage.getItem('theme');
    return ['light', 'dark'].includes(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
};

/** `choice` is light, dark or system. index.html applies it before React loads. */
export const ThemeProvider = ({ children }) => {
  const [choice, setChoice] = useState(readChoice);
  const [isDark, setIsDark] = useState(document.documentElement.dataset.theme === 'dark');

  useEffect(() => {
    const media = systemDark();
    const apply = () => {
      const dark = choice === 'dark' || (choice === 'system' && media.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      setIsDark(dark);
    };
    apply();
    try { localStorage.setItem('theme', choice); } catch { /* storage blocked: lasts until reload */ }
    const forPaper = () => { document.documentElement.dataset.theme = 'light'; };
    media.addEventListener('change', apply);
    window.addEventListener('beforeprint', forPaper);
    window.addEventListener('afterprint', apply);
    return () => {
      media.removeEventListener('change', apply);
      window.removeEventListener('beforeprint', forPaper);
      window.removeEventListener('afterprint', apply);
    };
  }, [choice]);

  return <ThemeContext.Provider value={{ choice, setChoice, isDark }}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => useContext(ThemeContext);
