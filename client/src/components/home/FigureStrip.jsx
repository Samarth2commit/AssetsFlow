import React from 'react';
import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';

const FIGURES = [
  { key: 'available', label: 'Assets available', to: '/assets?status=AVAILABLE' },
  { key: 'allocated', label: 'Assets allocated', to: '/assets?status=ALLOCATED' },
  { key: 'maintenanceToday', label: 'Maintenance today', to: '/maintenance', hint: 'In repair now, or finished today' },
  { key: 'activeBookings', label: 'Active bookings', to: '/resource-booking', hint: 'Under way or still to come' },
  { key: 'pendingTransfers', label: 'Pending transfers', to: '/allocations/transfers' },
  { key: 'upcomingReturns', label: 'Upcoming returns', to: '#due-back', hint: 'Due in the next 7 days, including today' },
];

const itemClass = 'group bg-surface px-4 py-3 outline-offset-[-3px] hover:bg-sunken';

/** The figures that apply to this role, in one strip. Overdue returns stand apart, as they need action. */
export const FigureStrip = ({ figures }) => {
  const Anchor = ({ to, ...props }) => (to.startsWith('#') ? <a href={to} {...props} /> : <Link to={to} {...props} />);
  const late = figures.overdueReturns > 0;
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line shadow-raised sm:grid-cols-4 xl:grid-cols-7">
      {FIGURES.filter((f) => figures[f.key] !== undefined).map((f) => (
        <Anchor key={f.key} to={f.to} title={f.hint} className={itemClass}>
          <span className="block text-2xl font-semibold tabular-nums tracking-tight">{figures[f.key]}</span>
          <span className="mt-0.5 block text-xs text-muted">{f.label}</span>
        </Anchor>
      ))}
      <a href="#overdue" className={`col-span-2 px-4 py-3 outline-offset-[-3px] xl:col-span-1 ${late ? 'bg-danger-soft text-danger' : 'bg-surface hover:bg-sunken'}`}>
        <span className="flex items-center gap-2 text-2xl font-semibold tabular-nums tracking-tight">
          {figures.overdueReturns}
          {late && <TriangleAlert className="h-5 w-5" aria-hidden="true" />}
        </span>
        <span className={`mt-0.5 block text-xs ${late ? '' : 'text-muted'}`}>Overdue returns</span>
      </a>
    </div>
  );
};

export default FigureStrip;
