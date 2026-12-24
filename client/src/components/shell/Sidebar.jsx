import React from 'react';
import { NavLink } from 'react-router-dom';
import { pagesFor } from './navigation';

export const Sidebar = ({ role, onNavigate }) => (
  <div className="flex h-full flex-col">
    <div className="flex h-shell shrink-0 items-center px-5 text-base font-semibold tracking-tight">AssetFlow</div>
    <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
      {pagesFor(role).map(({ label, path, icon: Icon }) => (
        <NavLink
          key={path}
          to={path}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex h-10 items-center gap-3 rounded-control px-3 text-sm transition-colors ${
              isActive ? 'bg-primary-light font-semibold text-primary' : 'text-muted hover:bg-sunken hover:text-fg'
            }`
          }
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </nav>
  </div>
);

export default Sidebar;
