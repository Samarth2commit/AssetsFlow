import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, ArrowRight, ClipboardCheck, FilePen, RefreshCw, Wrench } from 'lucide-react';
import api from '../../services/api';
import { errorMessage, humanize } from '../../services/format';
import { Card, EmptyState, ErrorState, SkeletonRows, Tabs, Timeline } from '../ui';

const ICONS = { ALLOCATION: ArrowLeftRight, REPAIR: Wrench, AUDIT: ClipboardCheck, STATUS: RefreshCw, RECORD: FilePen };
const FILTERS = [
  { id: 'ALL', label: 'All', has: () => true },
  { id: 'ALLOCATION', label: 'Allocations', has: (e) => e.kind === 'ALLOCATION' },
  { id: 'REPAIR', label: 'Repairs', has: (e) => e.kind === 'REPAIR' },
  { id: 'AUDIT', label: 'Audits', has: (e) => e.kind === 'AUDIT' },
  { id: 'STATUS', label: 'Status changes', has: (e) => Boolean(e.statusChange) },
];

const StatusChange = ({ from, to }) => (
  <span className="inline-flex items-center gap-1 text-xs text-muted">
    <span className="sr-only">Status: </span>
    {from && <>{humanize(from)} <ArrowRight className="h-3 w-3" aria-label="to" /></>} <span className="font-medium text-fg">{humanize(to)}</span>
  </span>
);

/** Allocations, repairs, audits and changes in one timeline. */
export const AssetHistory = ({ assetId }) => {
  const [filter, setFilter] = useState('ALL');
  const { data: entries, error, refetch } = useQuery({
    queryKey: ['asset-timeline', assetId],
    queryFn: async () => (await api.get(`/api/assets/${assetId}/timeline`)).data.data,
  });

  let content = <SkeletonRows rows={4} />;
  if (entries) {
    const shown = entries.filter(FILTERS.find((f) => f.id === filter).has);
    const tabs = FILTERS.map((f) => ({ id: f.id, label: f.label, count: entries.filter(f.has).length }));
    content = (
      <>
        <Tabs label="Filter history" items={tabs} value={filter} onChange={setFilter} />
        <div role="tabpanel">
          {shown.length === 0 ? (
            <EmptyState title="Nothing here yet">{filter === 'ALL' ? 'Allocations, repairs and audits will appear here.' : 'Choose All to see the full history.'}</EmptyState>
          ) : (
            <Timeline
              entries={shown.map((e) => ({
                ...e, icon: ICONS[e.kind], meta: e.actor && `by ${e.actor}`,
                extra: e.statusChange && <StatusChange {...e.statusChange} />,
              }))}
            />
          )}
        </div>
      </>
    );
  } else if (error) {
    content = <ErrorState message={errorMessage(error, 'Check your connection.')} onRetry={refetch} />;
  }
  return <Card title="History" flush>{content}</Card>;
};

export default AssetHistory;
