import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Wrench } from 'lucide-react';
import api from '../services/api';
import { errorMessage, plural } from '../services/format';
import { useAuth } from '../contexts/AuthContext';
import Page from '../layouts/Page';
import { Button, Card, ErrorState, Skeleton, SkeletonRows } from '../components/ui';
import { ApprovalQueue } from '../components/home/ApprovalQueue';
import { BookingsList, DueBackList, InRepairList, MyAssets, MyRequests, OverdueList, ServiceList } from '../components/home/AssetLists';
import { FigureStrip } from '../components/home/FigureStrip';
import { Exceptions, Trends } from '../components/home/Oversight';
import { StatusBreakdown } from '../components/home/StatusBreakdown';

const Columns = ({ main, side }) => (
  <div className="grid items-start gap-6 lg:grid-cols-5">
    <div className="min-w-0 space-y-6 lg:col-span-3">{main}</div>
    <div className="min-w-0 space-y-6 lg:col-span-2">{side}</div>
  </div>
);

const EmployeeHome = ({ data }) => (
  <Columns
    main={<><MyAssets assets={data.mine.assets} /><MyRequests requests={data.mine.requests} /></>}
    side={<BookingsList bookings={data.bookings} />}
  />
);

/** Admins, Asset Managers and Department Heads. The server has already limited the data to their scope. */
const TeamHome = ({ data }) => {
  const breakdown = <StatusBreakdown statuses={data.statuses} />;
  return (
  <>
    {data.oversight && (
      <Columns main={<Trends weeks={data.oversight.weeks} />} side={<><Exceptions exceptions={data.oversight.exceptions} overdue={data.figures.overdueReturns} />{breakdown}</>} />
    )}
    <Columns
      main={<><ApprovalQueue queue={data.queue} /><InRepairList repairs={data.inRepair} /></>}
      side={(
        <>
          <OverdueList items={data.overdue} total={data.figures.overdueReturns} />
          {!data.oversight && breakdown}
          <DueBackList items={data.upcoming} total={data.figures.upcomingReturns} />
          {data.service && <ServiceList services={data.service} />}
          <BookingsList bookings={data.bookings} showPerson />
        </>
      )}
    />
  </>
  );
};

export const Dashboard = () => {
  const { user } = useAuth();
  const isEmployee = user.role === 'EMPLOYEE';
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['home'],
    queryFn: async () => (await api.get('/api/home')).data.data,
    refetchOnMount: 'always',
  });

  const waiting = data?.queue.total;
  return (
    <Page
      title={waiting ? `${plural(waiting, 'request')} waiting for you` : `Hello, ${user.name.split(' ')[0]}`}
      description={new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      actions={isEmployee ? (
        <>
          <Button icon={Wrench} to="/maintenance?new=1">Report a problem</Button>
          <Button variant="primary" icon={CalendarDays} to="/resource-booking?new=1">Book something</Button>
        </>
      ) : null}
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
          <FigureStrip figures={data.figures} isEmployee={isEmployee} />
          {isEmployee ? <EmployeeHome data={data} /> : <TeamHome data={data} />}
        </>
      )}
    </Page>
  );
};

export default Dashboard;
