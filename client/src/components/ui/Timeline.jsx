import React from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../../services/format';

/** `entries` is [{ id, icon, title, detail, meta, at, link, extra }], newest first. */
export const Timeline = ({ entries }) => (
  <ol className="px-4 py-5">
    {entries.map((entry, i) => {
      const Icon = entry.icon;
      const last = i === entries.length - 1;
      return (
        <li key={entry.id} className={`relative flex gap-3 ${last ? '' : 'pb-6'}`}>
          {!last && <span className="absolute bottom-0 left-4 top-8 w-px -translate-x-1/2 bg-line" aria-hidden="true" />}
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-sunken text-muted">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 pt-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-sm font-medium">
                {entry.link ? <Link to={entry.link} className="underline-offset-2 hover:underline">{entry.title}</Link> : entry.title}
              </p>
              {entry.extra}
            </div>
            {entry.detail && <p className="mt-0.5 break-words text-sm text-fg">{entry.detail}</p>}
            <p className="mt-0.5 text-xs text-muted">
              <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
              {entry.meta && ` · ${entry.meta}`}
            </p>
          </div>
        </li>
      );
    })}
  </ol>
);

export default Timeline;
