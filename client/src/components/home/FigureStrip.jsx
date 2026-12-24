import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, CalendarDays, CircleCheck, Clock, TriangleAlert, UserRound, Wrench } from 'lucide-react';

// Icon colours follow the status they count, the same as badges everywhere else
const FIGURES = [
  { key: 'available', label: 'Assets available', to: '/assets?status=AVAILABLE', icon: CircleCheck, color: 'text-success' },
  { key: 'allocated', label: 'Assets allocated', mine: 'Assets you hold', to: '/assets?status=ALLOCATED', mineTo: '#my-assets', icon: UserRound, color: 'text-info' },
  { key: 'maintenanceToday', label: 'Maintenance today', to: '/maintenance', hint: 'In repair now, or finished today', icon: Wrench, color: 'text-warning' },
  { key: 'activeBookings', label: 'Active bookings', to: '/resource-booking', hint: 'Under way or still to come', icon: CalendarDays, color: 'text-primary' },
  { key: 'pendingTransfers', label: 'Pending transfers', to: '/allocations/transfers', icon: ArrowLeftRight, color: 'text-warning' },
  { key: 'upcomingReturns', label: 'Upcoming returns', to: '#due-back', mineTo: '#my-assets', hint: 'Due in the next 7 days, including today', icon: Clock, color: 'text-info' },
  { key: 'overdueReturns', label: 'Overdue returns', to: '#overdue', mineTo: '#my-assets', icon: TriangleAlert, color: 'text-muted' },
];

/** The figures that apply to this role, in one strip. Overdue returns stand out when there are any. */
export const FigureStrip = ({ figures, isEmployee }) => {
  const shown = FIGURES.filter((f) => figures[f.key] !== undefined);
  return (
    <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line shadow-raised sm:grid-cols-4 ${isEmployee ? 'xl:grid-cols-6' : 'xl:grid-cols-7'}`}>
      {shown.map(({ key, label, mine, to, mineTo, hint, icon: Icon, color }, i) => {
        const late = key === 'overdueReturns' && figures[key] > 0;
        const target = (isEmployee && mineTo) || to;
        const Anchor = target.startsWith('#') ? 'a' : Link;
        const fill = i === shown.length - 1 && shown.length % 2 ? 'col-span-2 xl:col-span-1' : '';
        return (
          <Anchor
            key={key}
            {...(target.startsWith('#') ? { href: target } : { to: target })}
            title={hint}
            className={`px-4 py-3 outline-offset-[-3px] ${fill} ${late ? 'bg-danger-soft text-danger' : 'bg-surface hover:bg-sunken'}`}
          >
            <span className="flex items-center justify-between text-2xl font-semibold tabular-nums">
              {figures[key]}
              <Icon className={`h-5 w-5 ${late ? '' : color}`} aria-hidden="true" />
            </span>
            <span className={`mt-0.5 block text-xs ${late ? 'font-medium' : 'text-muted'}`}>{(isEmployee && mine) || label}</span>
          </Anchor>
        );
      })}
    </div>
  );
};

export default FigureStrip;
