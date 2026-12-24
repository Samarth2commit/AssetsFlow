import { formatDate } from '../../services/format';

export const percent = (value) => (value === null || value === undefined ? 'No data' : `${(value * 100).toFixed(1)}%`);

/** How a value of each column type reads on screen */
export const show = (value, type) => {
  if (type === 'percent') return percent(value);
  if (value === null || value === undefined || value === '') return type === 'date' ? 'Never' : 'None';
  if (type === 'date') return formatDate(value);
  return type === 'number' ? value.toLocaleString() : value;
};

const short = (date, options) => new Date(date).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' });

/** The name of one step on the time axis: a month, a week or a day */
export const stepName = ({ from, to }, unit) => {
  if (unit === 'month') return short(from, { month: 'long', year: 'numeric' });
  return unit === 'day' ? formatDate(from) : `${short(from, { day: 'numeric', month: 'short' })} to ${short(to, { day: 'numeric', month: 'short' })}`;
};
export const stepTick = ({ from }, unit) => short(from, unit === 'month' ? { month: 'short' } : { day: 'numeric', month: 'short' });
