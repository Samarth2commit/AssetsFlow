import React from 'react';

/** Label and value pairs. Pairs without a value are left out. */
export const Facts = ({ items }) => (
  <dl className="space-y-3 text-sm">
    {items.filter(([, value]) => value).map(([label, value]) => (
      <div key={label} className="grid grid-cols-[7.5rem_1fr] gap-3"><dt className="text-muted">{label}</dt><dd className="min-w-0 break-words">{value}</dd></div>
    ))}
  </dl>
);

export default Facts;
