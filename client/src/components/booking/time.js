export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const SNAP = 15 * MINUTE;

export const dayStart = (date, plus = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + plus);
export const snap = (time, round = Math.round) => new Date(round(new Date(time) / SNAP) * SNAP);

/** The days shown for a view: one day, Monday to Sunday, or the weeks that cover a month */
export const daysFor = (view, date) => {
  if (view === 'day') return [dayStart(date)];
  const first = view === 'month' ? new Date(date.getFullYear(), date.getMonth(), 1) : date;
  const monday = dayStart(first, -((first.getDay() + 6) % 7));
  if (view === 'week') return Array.from({ length: 7 }, (_, i) => dayStart(monday, i));
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const count = Math.ceil((Math.round((last - monday) / (24 * HOUR)) + 1) / 7) * 7;
  return Array.from({ length: count }, (_, i) => dayStart(monday, i));
};

export const step = (view, date, by) => {
  if (view === 'month') return new Date(date.getFullYear(), date.getMonth() + by, 1);
  return dayStart(date, by * (view === 'week' ? 7 : 1));
};

export const onDay = (entries, day) => {
  const end = dayStart(day, 1);
  return entries.filter((e) => new Date(e.startDateTime) < end && new Date(e.endDateTime) > day);
};

export const clock = (date) => new Date(date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

const pad = (n) => String(n).padStart(2, '0');
/** For <input type="date"> and <input type="time">, in the person's own time zone */
export const toFields = (value) => {
  const d = new Date(value);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
};

/** The next whole hour in working hours, for a booking with no time chosen yet */
export const nextSlot = (day) => {
  const now = new Date();
  const start = dayStart(day) > now ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9) : new Date(Math.ceil(now / HOUR) * HOUR);
  return { start, end: new Date(+start + HOUR) };
};
