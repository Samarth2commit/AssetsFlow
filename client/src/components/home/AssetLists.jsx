import React from 'react';
import { Link } from 'react-router-dom';
import { formatDate, humanize, plural, PRIORITY_TONES, REPAIR_TONES } from '../../services/format';
import { AssetTag, Badge, Card, EmptyState } from '../ui';

const AssetRow = ({ asset, detail, aside }) => (
  <li>
    <Link to={`/assets/${asset.id}`} className="flex items-start justify-between gap-3 px-4 py-3 outline-offset-[-3px] hover:bg-sunken">
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium"><AssetTag>{asset.assetTag}</AssetTag> {asset.name}</span>
        <span className="mt-1 block text-sm text-muted">{detail}</span>
      </span>
      <span className="shrink-0">{aside}</span>
    </Link>
  </li>
);

const More = ({ shown, total }) => (total > shown ? <p className="border-t border-line px-4 py-3 text-sm text-muted">Showing {shown} of {total}.</p> : null);

export const OverdueList = ({ items, total }) => (
  <Card id="overdue" title="Overdue returns" count={total} flush className="scroll-mt-20">
    {items.length === 0 ? <EmptyState title="Nothing is overdue" /> : (
      <ul className="divide-y divide-line">
        {items.map((a) => (
          <AssetRow key={a.id} asset={a.asset} detail={`${a.holder.name}, was due ${formatDate(a.dueDate)}`} aside={<Badge tone="danger">{plural(-a.daysUntilDue, 'day')} late</Badge>} />
        ))}
      </ul>
    )}
    <More shown={items.length} total={total} />
  </Card>
);

export const DueBackList = ({ items, total }) => (
  <Card id="due-back" title="Due back in 7 days" count={total} flush className="scroll-mt-20">
    {items.length === 0 ? <EmptyState title="Nothing is due this week" /> : (
      <ul className="divide-y divide-line">
        {items.map((a) => (
          <AssetRow
            key={a.id}
            asset={a.asset}
            detail={a.holder.name}
            aside={a.daysUntilDue === 0 ? <Badge tone="warning">Today</Badge> : <span className="text-sm text-muted">{formatDate(a.dueDate)}</span>}
          />
        ))}
      </ul>
    )}
    <More shown={items.length} total={total} />
  </Card>
);

export const InRepairList = ({ repairs }) => (
  <Card title="In repair" count={repairs.total} flush action={<Link to="/maintenance" className="text-sm font-medium text-primary hover:underline">Open board</Link>}>
    {repairs.items.length === 0 ? <EmptyState title="Nothing is in repair" /> : (
      <ul className="divide-y divide-line">
        {repairs.items.map((r) => (
          <AssetRow
            key={r.id}
            asset={r.asset}
            detail={`${r.technician?.name ?? 'No technician yet'}, reported ${r.daysOpen ? `${plural(r.daysOpen, 'day')} ago` : 'today'}`}
            aside={(
              <span className="flex flex-col items-end gap-1">
                <Badge tone={r.technician ? REPAIR_TONES[r.status] : 'warning'}>{r.technician ? humanize(r.status) : 'Needs a technician'}</Badge>
                {['HIGH', 'CRITICAL'].includes(r.priority) && <Badge tone={PRIORITY_TONES[r.priority]}>{humanize(r.priority)} priority</Badge>}
              </span>
            )}
          />
        ))}
      </ul>
    )}
    <More shown={repairs.items.length} total={repairs.total} />
  </Card>
);
