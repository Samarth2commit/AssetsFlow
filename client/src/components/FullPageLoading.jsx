import React, { useEffect, useState } from 'react';

const SLOW_AFTER = 4000; // ms

/** Shown while the sign-in is checked. A free server that was asleep needs about a minute, so say so. */
export const FullPageLoading = () => {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas px-4 text-center">
      <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-t-2 border-primary" aria-hidden="true" />
      {isSlow ? <p className="max-w-xs text-sm">The server is starting. This can take about a minute.</p> : <span className="sr-only">Loading</span>}
    </div>
  );
};

export default FullPageLoading;
