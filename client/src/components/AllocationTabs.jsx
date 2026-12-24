import React from 'react';
import { NavLink } from 'react-router-dom';

const PAGES = [
  ['/allocations', 'All allocations'], ['/allocations/transfers', 'Transfers'], ['/allocations/returns', 'Returns'], ['/allocations/history', 'History'],
];

export const AllocationTabs = () => (
  <nav aria-label="Allocations" className="flex gap-1 overflow-x-auto border-b border-line">
    {PAGES.map(([to, label]) => (
      <NavLink
        key={to}
        to={to}
        end
        className={({ isActive }) => `-mb-px flex h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium outline-offset-[-3px] ${isActive ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-fg'}`}
      >
        {label}
      </NavLink>
    ))}
  </nav>
);

export default AllocationTabs;
