import React from 'react';
import { Link } from 'react-router-dom';
import { ASSET_TONES, humanize } from '../../services/format';
import { Card } from '../ui';

const ORDER = ['AVAILABLE', 'ALLOCATED', 'RESERVED', 'UNDER_MAINTENANCE', 'LOST', 'RETIRED', 'DISPOSED'];
const DOTS = { success: 'bg-success', info: 'bg-info', warning: 'bg-warning', danger: 'bg-danger', neutral: 'bg-line-strong' };

/** How many assets are in each status. Every row opens the matching list. */
export const StatusBreakdown = ({ statuses }) => {
  const rows = ORDER.filter((s) => statuses[s]).map((status) => ({ status, count: statuses[status] }));
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <Card title="Assets by status" count={total} flush>
      {total === 0 ? <p className="p-4 text-sm text-muted">No assets are registered yet.</p> : (
        <ul className="py-2">
          {rows.map(({ status, count }) => (
            <li key={status}>
              <Link to={`/assets?status=${status}`} title={`${count} of ${total} assets`} className="grid grid-cols-[9.5rem_1fr_2rem] items-center gap-2 px-4 py-1.5 text-sm outline-offset-[-3px] hover:bg-sunken">
                <span className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${DOTS[ASSET_TONES[status]]}`} aria-hidden="true" />{humanize(status)}</span>
                <span className="h-2" aria-hidden="true"><span className="block h-2 rounded-r bg-primary" style={{ width: `${(count / max) * 100}%` }} /></span>
                <span className="text-right font-medium tabular-nums">{count}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

export default StatusBreakdown;
