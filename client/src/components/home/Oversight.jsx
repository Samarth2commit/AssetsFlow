import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, CircleCheck, TriangleAlert } from 'lucide-react';
import { formatDate } from '../../services/format';
import { Card } from '../ui';

const SERIES = [
  { key: 'allocated', label: 'Allocated' },
  { key: 'returned', label: 'Returned' },
  { key: 'repairs', label: 'Problems reported' },
];

const compare = (now, before) => {
  if (now === before) return 'Same as last week';
  return `${Math.abs(now - before)} ${now > before ? 'more' : 'fewer'} than last week`;
};

/** Three small charts with one scale, so their heights can be compared. */
export const Trends = ({ weeks }) => {
  const max = Math.max(1, ...weeks.flatMap((w) => SERIES.map((s) => w[s.key])));
  return (
    <Card title="Last 8 weeks">
      <div className="grid gap-6 sm:grid-cols-3">
        {SERIES.map(({ key, label }) => (
          <figure key={key}>
            <figcaption className="text-sm">
              <span className="text-muted">{label} this week</span>
              <span className="mt-0.5 block text-2xl font-semibold">{weeks.at(-1)[key]}</span>
              <span className="text-xs text-muted">{compare(weeks.at(-1)[key], weeks.at(-2)[key])}</span>
            </figcaption>
            <div className="mt-3 flex h-20 items-end gap-0.5 border-b border-line-strong" aria-hidden="true">
              {weeks.map((w, i) => (
                <div key={w.week} className="group relative flex h-full flex-1 items-end">
                  <div className={`w-full rounded-t ${i === weeks.length - 1 ? 'bg-primary' : 'bg-primary/50'} group-hover:bg-primary-hover`} style={{ height: `${(w[key] / max) * 100}%` }} />
                  <span className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded border border-line bg-surface px-2 py-1 text-xs shadow-overlay group-hover:block ${i > 3 ? 'right-0' : 'left-0'}`}>
                    {w[key]}, week of {formatDate(w.week)}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-xs text-muted" aria-hidden="true"><span>8 weeks ago</span><span>Now</span></div>
          </figure>
        ))}
      </div>
      <table className="sr-only">
        <caption>Activity per week</caption>
        <thead><tr><th>Week of</th>{SERIES.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead>
        <tbody>{weeks.map((w) => <tr key={w.week}><th>{formatDate(w.week)}</th>{SERIES.map((s) => <td key={s.key}>{w[s.key]}</td>)}</tr>)}</tbody>
      </table>
    </Card>
  );
};

/** Only what is stuck or wrong. A quiet week shows one line. */
export const Exceptions = ({ exceptions, overdue }) => {
  const rows = [
    [overdue, 'returns are overdue', 'return is overdue', '#overdue'],
    [exceptions.staleRequests, 'requests have waited over 3 days', 'request has waited over 3 days', '#queue'],
    [exceptions.unassignedRepairs, 'repairs have no technician', 'repair has no technician', '/maintenance'],
    [exceptions.lostRecently, 'assets were lost in the last 30 days', 'asset was lost in the last 30 days', '/assets?status=LOST'],
    [exceptions.peopleWithoutDepartment, 'people have no department', 'person has no department', '/organization-setup?tab=people&department=none'],
  ].filter(([count]) => count > 0);
  return (
    <Card title="Needs attention" flush>
      {rows.length === 0 ? (
        <p className="flex items-center gap-2 p-4 text-sm"><CircleCheck className="h-4 w-4 text-success" aria-hidden="true" /> Nothing is stuck or overdue.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map(([count, many, one, to]) => {
            const Anchor = to.startsWith('#') ? 'a' : Link;
            return (
              <li key={many}>
                <Anchor {...(to.startsWith('#') ? { href: to } : { to })} className="flex items-center gap-3 px-4 py-3 text-sm outline-offset-[-3px] hover:bg-sunken">
                  <TriangleAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <span className="flex-1"><strong className="font-semibold">{count}</strong> {count === 1 ? one : many}</span>
                  <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
                </Anchor>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};
