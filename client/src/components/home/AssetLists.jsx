import React from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatSlot, humanize, timeAgo, plural, PRIORITY_TONES, REPAIR_TONES } from '../../services/format';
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

export const BookingsList = ({ bookings, showPerson }) => (
  <Card title="Next bookings" flush action={<Link to="/resource-booking" className="text-sm font-medium text-primary hover:underline">Open calendar</Link>}>
    {bookings.length === 0 ? <EmptyState title="No bookings ahead" /> : (
      <ul className="divide-y divide-line">
        {bookings.map((b) => (
          <li key={b.id} className="px-4 py-3">
            <p className="text-sm font-medium">{b.title}</p>
            <p className="mt-0.5 text-sm text-muted">{b.resource.name}{showPerson && `, ${b.bookedFor.name}`}</p>
            <p className="mt-0.5 text-xs text-muted">{formatSlot(b.start, b.end)}</p>
          </li>
        ))}
      </ul>
    )}
  </Card>
);

export const ServiceList = ({ services }) => (
  <Card title="Service due in 14 days" count={services.length} flush action={<Link to="/maintenance/schedules" className="text-sm font-medium text-primary hover:underline">Open plan</Link>}>
    {services.length === 0 ? <EmptyState title="No service is due" /> : (
      <ul className="divide-y divide-line">
        {services.map((s) => (
          <li key={s.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
            <span className="min-w-0"><span className="block font-medium">{s.title}</span><span className="mt-0.5 block text-muted">{s.asset ? `${s.asset.assetTag} ${s.asset.name}` : `${s.category.name}, ${plural(s.assetCount, 'asset')}`}</span></span>
            <span className="shrink-0 text-muted">{formatDate(s.dueDate)}</span>
          </li>
        ))}
      </ul>
    )}
  </Card>
);

const dueBadge = (days) => {
  if (days < 0) return <Badge tone="danger">{plural(-days, 'day')} late</Badge>;
  if (days === 0) return <Badge tone="warning">Due today</Badge>;
  return days <= 7 ? <Badge tone="info">Due in {plural(days, 'day')}</Badge> : null;
};

export const MyAssets = ({ assets }) => (
  <Card id="my-assets" title="Assets you hold" count={assets.length} flush className="scroll-mt-20">
    {assets.length === 0 ? <EmptyState title="You hold no assets">Anything allocated to you appears here.</EmptyState> : (
      <ul className="divide-y divide-line">
        {assets.map((a) => (
          <AssetRow
            key={a.id}
            asset={a.asset}
            detail={a.dueDate ? `Due back ${formatDate(a.dueDate)}` : 'No return date'}
            aside={a.asset.status === 'UNDER_MAINTENANCE' ? <Badge tone="warning">In repair</Badge> : a.dueDate && dueBadge(a.daysUntilDue)}
          />
        ))}
      </ul>
    )}
  </Card>
);

const REQUESTS = {
  TRANSFER: (r) => `Transfer to ${r.to.name}`, RETURN: () => 'Return', REPAIR: () => 'Repair',
};

export const MyRequests = ({ requests }) => (
  <Card title="Your open requests" count={requests.length} flush>
    {requests.length === 0 ? <EmptyState title="No open requests" /> : (
      <ul className="divide-y divide-line">
        {requests.map((r) => (
          <AssetRow
            key={r.id}
            asset={r.asset}
            detail={`${REQUESTS[r.type](r)}, sent ${timeAgo(r.createdAt)}`}
            aside={<Badge tone={REPAIR_TONES[r.status]}>{r.status === 'PENDING' ? 'Waiting for approval' : humanize(r.status)}</Badge>}
          />
        ))}
      </ul>
    )}
  </Card>
);
