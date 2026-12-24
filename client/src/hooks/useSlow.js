import { useEffect, useState } from 'react';

const SLOW_AFTER = 4000; // ms

/** True once something has taken long enough to need an explanation. */
export const useSlow = (isBusy) => {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (!isBusy) return undefined;
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER);
    return () => { clearTimeout(timer); setIsSlow(false); };
  }, [isBusy]);
  return isBusy && isSlow;
};

export default useSlow;
