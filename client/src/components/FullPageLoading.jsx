import React from 'react';
import { useSlow } from '../hooks/useSlow';

export const WAKING = 'Waking the server, this can take a minute.';

/** Shown while the sign-in is checked. A free server that was asleep needs about a minute, so say so. */
export const FullPageLoading = () => {
  const isSlow = useSlow(true);
  return (
    <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas px-4 text-center">
      <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-t-2 border-primary" aria-hidden="true" />
      {isSlow ? <p className="max-w-xs text-sm">{WAKING}</p> : <span className="sr-only">Loading</span>}
    </div>
  );
};

export default FullPageLoading;
