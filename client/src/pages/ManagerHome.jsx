import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import api from '../services/api';
import { errorMessage, plural } from '../services/format';
import Page from '../layouts/Page';
import { Button, Card, ErrorState, Skeleton, SkeletonRows } from '../components/ui';
import { ApprovalQueue } from '../components/home/ApprovalQueue';
import { DueBackList, InRepairList, OverdueList } from '../components/home/AssetLists';
import { FigureStrip } from '../components/home/FigureStrip';

const today = () => new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export const ManagerHome = () => {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['home'],
    queryFn: async () => (await api.get('/api/home')).data.data,
    refetchOnMount: 'always',
  });

  const title = data?.queue.total ? `${plural(data.queue.total, 'request')} waiting for you` : 'Home';
  return (
    <Page
      title={title}
      description={today()}
      actions={<Button variant="primary" icon={Plus} to="/assets?new=1">Register asset</Button>}
    >
      {isPending && (
        <>
          <Skeleton className="h-[74px] w-full rounded-card" />
          <Card flush><SkeletonRows rows={5} /></Card>
        </>
      )}
      {error && !data && <Card><ErrorState message={errorMessage(error, 'Check your connection.')} onRetry={refetch} /></Card>}
      {data && (
        <>
          <FigureStrip figures={data.figures} />
          <div className="grid items-start gap-6 lg:grid-cols-5">
            <div className="min-w-0 space-y-6 lg:col-span-3">
              <ApprovalQueue queue={data.queue} />
              <InRepairList repairs={data.inRepair} />
            </div>
            <div className="min-w-0 space-y-6 lg:col-span-2">
              <OverdueList items={data.overdue} total={data.figures.overdueReturns} />
              <DueBackList items={data.upcoming} total={data.figures.upcomingReturns} />
            </div>
          </div>
        </>
      )}
    </Page>
  );
};

export default ManagerHome;
