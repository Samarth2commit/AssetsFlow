import React, { useEffect, useRef, useState } from 'react';
import { formatSlot } from '../../services/format';
import { clock, dayStart, HOUR, MINUTE, onDay, snap } from './time';

const HOUR_PX = 48;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

const look = (entry) => {
  if (entry.status === 'COMPLETED') return 'border-line-strong bg-sunken text-muted';
  if (entry.isPrivate) return 'border-dashed border-line-strong bg-sunken text-fg';
  return entry.isOwn ? 'border-primary bg-primary text-white' : 'border-info-line bg-info-soft text-info';
};

/** Where a stretch of time sits in one day's column */
const box = (day, start, end) => {
  const from = Math.max(0, (new Date(start) - day) / HOUR);
  const to = Math.min(24, (new Date(end) - day) / HOUR);
  return { top: from * HOUR_PX, height: Math.max(20, (to - from) * HOUR_PX - 2) };
};

/**
 * Day and week view. With a mouse or pen: drag empty space to choose a time, drag a booking to move it,
 * Escape to give up. Touch keeps scrolling the page, so there a tap picks an hour. Everything here can
 * also be done with "New booking" and "Reschedule".
 */
export const TimeGrid = ({ days, entries, canMove, onCreate, onMove, onOpen, isReadOnly }) => {
  const scrollRef = useRef(null);
  const gridRef = useRef(null);
  const drag = useRef(null);
  const skipClick = useRef(false);
  const [preview, setPreview] = useState(null); // { id, start, end }
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    scrollRef.current.scrollTop = 7.5 * HOUR_PX;
    const timer = setInterval(() => setNow(new Date()), MINUTE);
    return () => clearInterval(timer);
  }, []);

  const stop = () => { drag.current = null; setPreview(null); };
  const isDragging = Boolean(preview);
  useEffect(() => {
    if (!isDragging) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') { skipClick.current = true; stop(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDragging]);

  const timeAt = ({ clientX, clientY }, inDay) => {
    const rect = gridRef.current.getBoundingClientRect();
    const column = Math.floor(((clientX - rect.left) / rect.width) * days.length);
    const day = inDay ?? days[Math.min(days.length - 1, Math.max(0, column))];
    const minutes = Math.min(24 * 60, Math.max(0, ((clientY - rect.top) / HOUR_PX) * 60));
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
  };

  const onPointerDown = (event) => {
    skipClick.current = false;
    if (isReadOnly || event.button !== 0 || event.pointerType === 'touch') return;
    const id = event.target.closest('[data-entry]')?.dataset.entry;
    const entry = id && entries.find((e) => e.id === id);
    if (entry && !canMove(entry)) return;
    const at = timeAt(event);
    drag.current = { entry, at, x: event.clientX, y: event.clientY, grab: entry ? at - new Date(entry.startDateTime) : 0 };
  };

  const onPointerMove = (event) => {
    const d = drag.current;
    if (!d) return;
    if (!d.slot) {
      if (Math.hypot(event.clientX - d.x, event.clientY - d.y) < 6) return;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const at = timeAt(event);
    if (d.entry) {
      const start = snap(at - d.grab);
      d.slot = { id: d.entry.id, start, end: new Date(+start + (new Date(d.entry.endDateTime) - new Date(d.entry.startDateTime))) };
    } else {
      // Stay in the column the drag began in
      const reach = timeAt(event, dayStart(d.at));
      const start = snap(Math.min(d.at, reach), Math.floor);
      d.slot = { start, end: new Date(Math.max(+start + 15 * MINUTE, snap(Math.max(d.at, reach), Math.ceil))) };
    }
    setPreview(d.slot);
  };

  const onPointerUp = () => {
    const d = drag.current;
    if (d?.slot) {
      skipClick.current = true;
      if (!d.entry) onCreate(d.slot.start, d.slot.end);
      else if (+d.slot.start !== +new Date(d.entry.startDateTime)) onMove(d.entry, d.slot.start, d.slot.end);
    }
    stop();
  };

  const onClick = (event) => {
    if (skipClick.current) { skipClick.current = false; return; }
    const id = event.target.closest('[data-entry]')?.dataset.entry;
    if (id) { const entry = entries.find((e) => e.id === id); if (!entry.isPrivate) onOpen(entry); return; }
    if (isReadOnly) return;
    const start = timeAt(event);
    start.setMinutes(start.getMinutes() < 30 ? 0 : 30, 0, 0);
    onCreate(start, new Date(+start + HOUR));
  };

  const columns = { gridTemplateColumns: `repeat(${days.length}, minmax(${days.length > 1 ? '6.5rem' : '0'}, 1fr))` };
  return (
    <div ref={scrollRef} role="region" aria-label="Calendar" tabIndex={0} className="relative h-[34rem] max-h-[70vh] overflow-auto outline-offset-[-3px]">
      <div className="flex min-w-full" style={{ width: 'max-content' }}>
        <div className="sticky left-0 z-20 w-14 shrink-0 border-r border-line bg-surface text-right text-xs text-muted" aria-hidden="true">
          <div className="sticky top-0 z-10 h-12 border-b border-line bg-surface" />
          {HOURS.map((h) => (
            <div key={h} style={{ height: HOUR_PX }} className="relative pr-2">
              {h > 0 && <span className="absolute -top-2 right-2">{new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })}</span>}
            </div>
          ))}
        </div>
        <div className="flex-1">
          <div className="sticky top-0 z-10 grid h-12 border-b border-line bg-surface" style={columns}>
            {days.map((day) => {
              const isToday = +day === +dayStart(now);
              return (
                <div key={+day} className={`flex items-center justify-center gap-1.5 border-l border-line text-sm first:border-l-0 ${isToday ? 'font-semibold text-primary' : 'text-muted'}`}>
                  {day.toLocaleDateString(undefined, { weekday: 'short' })} <span className={isToday ? '' : 'font-medium text-fg'}>{day.getDate()}</span>
                  {isToday && <span className="sr-only">(today)</span>}
                </div>
              );
            })}
          </div>
          {/* Pointer shortcuts only. The bookings inside are real buttons, and "New booking" covers the rest. */}
          <div
            ref={gridRef}
            className={`relative grid select-none ${isReadOnly ? '' : 'cursor-cell'}`}
            style={{ ...columns, height: 24 * HOUR_PX }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={stop}
            onClick={onClick}
          >
            {days.map((day) => (
              <div key={+day} className="relative border-l border-line first:border-l-0">
                {HOURS.slice(1).map((h) => <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: h * HOUR_PX }} />)}
                {day < now && <div className="pointer-events-none absolute inset-x-0 top-0 bg-fg/5" style={{ height: Math.min(24, (now - day) / HOUR) * HOUR_PX }} />}
                {+day === +dayStart(now) && <div className="pointer-events-none absolute inset-x-0 z-[5] border-t-2 border-danger" style={{ top: ((now - day) / HOUR) * HOUR_PX }} />}
                {onDay(entries, day).map((entry) => {
                  const place = box(day, entry.startDateTime, entry.endDateTime);
                  const title = entry.isPrivate ? 'Booked' : entry.title;
                  const what = `${title}, ${formatSlot(entry.startDateTime, entry.endDateTime)}`;
                  const inside = (
                    <>
                      <span className="block truncate text-xs font-semibold">{title}</span>
                      {place.height >= 36 && <span className="block truncate text-xs">{clock(entry.startDateTime)} to {clock(entry.endDateTime)}</span>}
                      {place.height >= 54 && entry.employee && !entry.isOwn && <span className="block truncate text-xs">{entry.employee.name}</span>}
                    </>
                  );
                  const props = {
                    'data-entry': entry.id, style: place, title: what,
                    className: `absolute inset-x-1 overflow-hidden rounded border px-1.5 text-left ${place.height >= 36 ? 'py-0.5' : ''} ${look(entry)} ${canMove(entry) && !isReadOnly ? 'cursor-grab' : entry.isPrivate ? 'cursor-default' : 'cursor-pointer'} ${preview?.id === entry.id ? 'opacity-40' : ''}`,
                  };
                  return entry.isPrivate ? <div key={entry.id} {...props}>{inside}</div> : <button key={entry.id} type="button" aria-label={what} {...props}>{inside}</button>;
                })}
                {preview && preview.start < dayStart(day, 1) && preview.end > day && (
                  <div className="pointer-events-none absolute inset-x-1 z-10 rounded border-2 border-primary bg-surface px-1.5 text-xs font-semibold text-primary shadow-overlay" style={box(day, preview.start, preview.end)}>
                    {clock(preview.start)} to {clock(preview.end)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TimeGrid;
