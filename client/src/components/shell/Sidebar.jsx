import React from 'react';
import { NavLink } from 'react-router-dom';
import { Logo } from './Brand';
import { pagesFor } from './navigation';

export const Sidebar = ({ user, onNavigate }) => (
  <div className="flex h-full flex-col bg-frame text-frame-text">
    <div className="flex h-shell shrink-0 items-center px-4">
      <Logo />
    </div>
    <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
      {pagesFor(user).map(({ label, path, icon: Icon, mark }) => (
        <NavLink
          key={path}
          to={path}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex h-10 items-center gap-3 rounded-control px-3 text-sm transition-colors focus-visible:outline-white ${
              isActive ? 'bg-primary font-semibold text-white' : 'hover:bg-frame-hover hover:text-white'
            }`
          }
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          {label}
          {mark && <span className="ml-auto rounded-full border border-current px-2 py-0.5 text-xs font-medium">{mark}</span>}
        </NavLink>
      ))}
    </nav>
  </div>
);

export default Sidebar;
