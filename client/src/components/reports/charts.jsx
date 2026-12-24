import React from 'react';
import { percent, stepName, stepTick } from './values';

const Tip = ({ value, label, align = 'left' }) => (
  <span aria-hidden="true" className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded border border-line bg-surface px-2 py-1 text-left text-xs shadow-overlay group-hover:block group-focus-visible:block ${align === 'right' ? 'right-0' : 'left-0'}`}>
    <strong className="block text-sm font-semibold">{value}</strong>
    <span className="text-muted">{label}</span>
  </span>
);

/** Share of days in use for each step in time. The axis always runs from 0 to 100%. */
export const TimeColumns = ({ rows, unit, onOpen }) => {
  const every = Math.ceil(rows.length / 7); // room for about seven labels on a phone
  return (
    <div className="flex gap-2 text-xs tabular-nums text-muted">
      <div className="flex h-48 flex-col justify-between text-right" aria-hidden="true">
        {['100%', '50%', '0%'].map((t) => <span key={t} className="h-0 -translate-y-2">{t}</span>)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative h-48">
          {['top-0 border-line', 'top-1/2 border-line', 'bottom-0 border-line-strong'].map((c) => <div key={c} className={`absolute inset-x-0 border-t ${c}`} aria-hidden="true" />)}
          <ol className="relative flex h-full gap-0.5">
            {rows.map((row, i) => (
              <li key={row.from} className="flex h-full flex-1 justify-center">
                <button
                  type="button"
                  onClick={() => onOpen(row)}
                  aria-label={`${stepName(row, unit)}: ${percent(row.utilization)}. Open the allocations`}
                  className="group relative flex h-full w-full items-end justify-center rounded-sm"
                >
                  <span className="w-full max-w-6 rounded-t bg-primary group-hover:bg-primary-hover" style={{ height: `${(row.utilization ?? 0) * 100}%` }} />
                  <Tip value={percent(row.utilization)} label={stepName(row, unit)} align={i >= rows.length / 2 ? 'right' : 'left'} />
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-1.5 flex gap-0.5" aria-hidden="true">
          {rows.map((row, i) => <span key={row.from} className="flex h-4 flex-1 justify-center overflow-visible whitespace-nowrap">{i % every === 0 && <span className="w-0"><span className="inline-block -translate-x-1/2">{stepTick(row, unit)}</span></span>}</span>)}
        </div>
      </div>
    </div>
  );
};

/** Ranked bars. Each row is one button, so the name is as easy to press as the bar. */
export const Bars = ({ rows, max = Math.max(1, ...rows.map((r) => r.value)), onOpen, action = 'Open the records' }) => (
  <ul className="space-y-1">
    {rows.map((row) => (
      <li key={row.id ?? row.label}>
        <button type="button" onClick={() => onOpen(row)} className="group -mx-2 block w-[calc(100%+1rem)] rounded-control px-2 py-1.5 text-left hover:bg-sunken">
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-baseline gap-2"><span className="truncate">{row.label}</span>{row.note && <span className="shrink-0 text-xs text-muted">{row.note}</span>}</span>
            <span className="shrink-0 font-medium tabular-nums">{row.shown ?? row.value}</span>
          </span>
          <span className="mt-1 block h-2 rounded-r bg-sunken group-hover:bg-line" aria-hidden="true">
            <span className="block h-full min-w-0.5 rounded-r bg-primary" style={{ width: `${(row.value / max) * 100}%` }} />
          </span>
          <span className="sr-only">{action}</span>
        </button>
      </li>
    ))}
  </ul>
);

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SHADES = [0.16, 0.36, 0.56, 0.78, 1];

/** Hours down, weekdays across, so it fits a phone. One colour, darker for busier. */
export const WeekHeatmap = ({ rows, onOpen }) => {
  const counts = new Map(rows.map((r) => [`${r.weekday}-${r.hour}`, r]));
  const max = Math.max(...rows.map((r) => r.bookings));
  const hours = rows.map((r) => r.hour);
  const [first, last] = [Math.min(9, ...hours), Math.max(17, ...hours)];
  const levels = Math.min(max, SHADES.length);
  const shade = (n) => ({ backgroundColor: `rgb(var(--primary) / ${SHADES[SHADES.length - levels + Math.ceil((n / max) * levels) - 1]})` });
  return (
    <div>
      <div className="grid grid-cols-[2.75rem_repeat(7,minmax(0,1fr))] gap-0.5 text-xs text-muted">
        <span />
        {DAYS.map((d) => <span key={d} className="pb-1 text-center">{d}</span>)}
        {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((hour) => (
          <React.Fragment key={hour}>
            <span className="self-center tabular-nums">{String(hour).padStart(2, '0')}:00</span>
            {DAYS.map((_, i) => {
              const row = counts.get(`${i + 1}-${hour}`);
              if (!row) return <span key={i} className="h-6 rounded-sm bg-sunken" />;
              const label = `${row.day} at ${row.time}`;
              const value = `${row.bookings} ${row.bookings === 1 ? 'booking' : 'bookings'}`;
              return (
                <button key={i} type="button" onClick={() => onOpen(row)} aria-label={`${label}: ${value}`} className="group relative h-6 rounded-sm hover:ring-2 hover:ring-fg" style={shade(row.bookings)}>
                  <Tip value={value} label={label} align={i > 3 ? 'right' : 'left'} />
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted" aria-hidden="true">
        1
        {Array.from({ length: levels }, (_, i) => <span key={i} className="h-3 w-5 rounded-sm" style={{ backgroundColor: `rgb(var(--primary) / ${SHADES[SHADES.length - levels + i]})` }} />)}
        {max} bookings
      </p>
    </div>
  );
};
