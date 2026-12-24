// Dates without a time are stored as midnight UTC, so read them back in UTC.
export const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : null;

export const formatDateTime = (value) =>
  new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const timeAgo = (value) => {
  const minutes = Math.floor((Date.now() - new Date(value)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? 'yesterday' : `${days} days ago`;
};

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** UNDER_MAINTENANCE becomes "Under maintenance" */
export const humanize = (value) => {
  const words = String(value ?? '').replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const ASSET_TONES = {
  AVAILABLE: 'success', ALLOCATED: 'info', RESERVED: 'warning', UNDER_MAINTENANCE: 'warning',
  LOST: 'danger', RETIRED: 'neutral', DISPOSED: 'neutral',
};
export const PRIORITY_TONES = { LOW: 'neutral', MEDIUM: 'neutral', HIGH: 'warning', CRITICAL: 'danger' };
export const REPAIR_TONES = {
  PENDING: 'warning', APPROVED: 'info', TECHNICIAN_ASSIGNED: 'info', IN_PROGRESS: 'info', RESOLVED: 'success', REJECTED: 'neutral',
};

export const errorMessage = (error, fallback) => error?.response?.data?.message || fallback;
