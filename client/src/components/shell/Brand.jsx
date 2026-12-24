import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { Button } from '../ui';

export const Logo = () => (
  <span className="flex items-center gap-2.5 text-base font-semibold text-white">
    <img src="/favicon.svg" alt="" className="h-7 w-7" />
    AssetFlow
  </span>
);

export const ThemeButton = ({ variant = 'ghost', ...props }) => {
  const { isDark, setChoice } = useTheme();
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  return <Button variant={variant} size="icon" icon={isDark ? Sun : Moon} onClick={() => setChoice(isDark ? 'light' : 'dark')} aria-label={label} title={label} {...props} />;
};
