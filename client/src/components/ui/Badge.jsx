import React from 'react';

const TONES = {
  success: ['border-success-line bg-success-soft text-success', 'bg-success'],
  warning: ['border-warning-line bg-warning-soft text-warning', 'bg-warning'],
  danger: ['border-danger-line bg-danger-soft text-danger', 'bg-danger'],
  info: ['border-info-line bg-info-soft text-info', 'bg-info'],
  neutral: ['border-line bg-sunken text-fg', 'bg-muted'],
};

export const Badge = ({ tone = 'neutral', children }) => {
  const [box, dot] = TONES[tone] ?? TONES.neutral;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${box}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {children}
    </span>
  );
};

export default Badge;
