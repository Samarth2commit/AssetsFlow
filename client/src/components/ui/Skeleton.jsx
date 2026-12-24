import React from 'react';

/** Size it with className. */
export const Skeleton = ({ className = 'h-4 w-full' }) => <div className={`animate-pulse rounded bg-sunken ${className}`} aria-hidden="true" />;

export const SkeletonRows = ({ rows = 3 }) => (
  <div role="status" className="space-y-4 p-4">
    <span className="sr-only">Loading</span>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="space-y-2">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-2/5" />
      </div>
    ))}
  </div>
);

export default Skeleton;
