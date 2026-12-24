import React from 'react';
import { plural } from '../../services/format';
import { clock, dayStart, onDay } from './time';

/** A month at a glance. Choosing a day opens it. */
export const MonthGrid = ({ days, month, entries, onPickDay }) => (
  <div>
    <div className="grid grid-cols-7 border-b border-line text-center text-xs text-muted" aria-hidden="true">
      {days.slice(0, 7).map((d) => <span key={+d} className="py-2">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>)}
    </div>
    <div className="grid grid-cols-7">
      {days.map((day) => {
        const list = onDay(entries, day);
        const isToday = +day === +dayStart(new Date());
        const label = `${day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length ? plural(list.length, 'booking') : 'free'}`;
        return (
          <button
            key={+day}
            type="button"
            onClick={() => onPickDay(day)}
            aria-label={label}
            className="flex min-h-16 min-w-0 flex-col gap-1 border-b border-r border-line p-1.5 text-left text-xs outline-offset-[-3px] hover:bg-sunken sm:min-h-24"
          >
            <span className={`${isToday ? 'font-semibold text-primary underline underline-offset-4' : day.getMonth() === month ? 'font-medium' : 'text-muted'}`}>{day.getDate()}</span>
            {list.slice(0, 3).map((e) => (
              <span key={e.id} className="hidden w-full truncate rounded bg-sunken px-1 sm:block">{clock(e.startDateTime)} {e.isPrivate ? 'Booked' : e.title}</span>
            ))}
            {list.length > 3 && <span className="hidden text-muted sm:block">{list.length - 3} more</span>}
            {list.length > 0 && <span className="rounded bg-primary px-1 text-center font-semibold text-white sm:hidden">{list.length}</span>}
          </button>
        );
      })}
    </div>
  </div>
);

export default MonthGrid;
