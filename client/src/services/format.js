// Dates without a time are stored as midnight UTC, so read them back in UTC.
export const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : null;

export const formatDateTime = (value) =>
  new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** "25 Dec, 9:00 AM to 10:00 AM", or both dates when it ends on another day */
export const formatSlot = (start, end) => {
  const [from, to] = [new Date(start), new Date(end)];
  const day = (d) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const time = (d) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const sameDay = from.toDateString() === to.toDateString();
  return `${day(from)}, ${time(from)} to ${sameDay ? '' : `${day(to)}, `}${time(to)}`;
};

export const timeAgo = (value) => {
  const minutes = Math.floor((Date.now() - new Date(value)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? 'yesterday' : `${days} days ago`;
};

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Every 3 months" */
export const every = ({ intervalCount, intervalUnit }) => (intervalCount === 1 ? `Every ${intervalUnit.toLowerCase()}` : `Every ${intervalCount} ${intervalUnit.toLowerCase()}s`);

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
