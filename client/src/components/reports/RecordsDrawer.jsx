import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '../../services/api';
import { errorMessage, formatDate, formatSlot, humanize, plural } from '../../services/format';
import { AssetTag, Badge, Drawer, EmptyState, ErrorState, SkeletonRows } from '../ui';
import { percent } from './values';

const span = (r) => `${formatDate(r.start)} to ${r.end ? formatDate(r.end) : 'now'}`;

const LINES = {
  assets: (r) => [`${plural(r.usedDays, 'day')} of ${r.serviceDays} allocated, ${percent(r.utilization)}`, r.category],
  allocations: (r) => [`${r.person}, ${plural(r.days, 'day')} in this period`, span(r)],
  'department-allocations': (r) => [r.person, `${span(r)}${r.due && !r.end ? `, due ${formatDate(r.due)}` : ''}`],
  repairs: (r) => [r.description, `Reported ${formatDate(r.start)}${r.end ? `, finished ${formatDate(r.end)}` : ''}`],
  bookings: (r) => [`${r.title}, ${r.person}`, formatSlot(r.start, r.end)],
};

/** The records behind one bar or cell. `view` is { title, kind, params }. */
export const RecordsDrawer = ({ view, onClose }) => {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['reports', 'records', view],
    queryFn: async () => (await api.get(`/api/reports/records/${view.kind}`, { params: view.params })).data.data,
    enabled: Boolean(view),
  });
  return (
    <Drawer isOpen={Boolean(view)} onClose={onClose} title={view?.title ?? 'Records'}>
      {view && isPending && <SkeletonRows rows={5} />}
      {view && error && <ErrorState message={errorMessage(error, 'Check your connection and try again.')} onRetry={refetch} />}
      {view && data && (
        <>
          <p className="text-sm text-muted">{data.total > data.rows.length ? `${data.total} records. The latest ${data.rows.length} are shown.` : plural(data.total, 'record')}</p>
          {data.total === 0 && <EmptyState title="Nothing to show" />}
          <ul className="mt-2 divide-y divide-line">
            {data.rows.map((r) => {
              const [first, second] = LINES[view.kind](r);
              const assetId = view.kind === 'assets' ? r.id : r.assetId;
              return (
                <li key={r.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={assetId ? `/assets/${assetId}` : `/resource-booking?booking=${r.id}`} className="font-medium text-primary underline-offset-2 hover:underline">{r.name}</Link>
                    {r.assetTag && <AssetTag>{r.assetTag}</AssetTag>}
                    {r.status && <Badge>{humanize(r.status)}</Badge>}
                  </div>
                  <p className="mt-1">{first}</p>
                  <p className="text-muted">{second}</p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Drawer>
  );
};

export default RecordsDrawer;
