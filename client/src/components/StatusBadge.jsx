import React from 'react';

const STYLES = {
  success: ['bg-green-50 text-green-700 border-green-200', 'bg-green-500'],
  warning: ['bg-amber-50 text-amber-800 border-amber-200', 'bg-amber-500'],
  danger: ['bg-red-50 text-red-700 border-red-200', 'bg-red-500'],
  info: ['bg-blue-50 text-blue-700 border-blue-200', 'bg-blue-500'],
  neutral: ['bg-gray-100 text-gray-600 border-gray-300', 'bg-gray-400'],
};

/**
 * Either pass `status` (ACTIVE is green, anything else neutral), or `type` and `label` to choose both.
 */
export const StatusBadge = ({ status, type, label }) => {
  const [box, dot] = STYLES[type ?? (status === 'ACTIVE' ? 'success' : 'neutral')] ?? STYLES.neutral;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border uppercase tracking-wider whitespace-nowrap ${box}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden="true"></span>
      {String(label ?? status ?? '').replace(/_/g, ' ')}
    </span>
  );
};

export default StatusBadge;
