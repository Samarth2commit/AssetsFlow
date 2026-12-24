import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useDismiss } from '../../hooks/useDismiss';
import { humanize } from '../../services/format';

const MODES = [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']];

export const UserMenu = () => {
  const { user, logout } = useAuth();
  const { choice, setChoice } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useDismiss(isOpen, () => setIsOpen(false));
  const initials = user?.name?.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label={`Account menu for ${user?.name}`}
        className="flex h-10 items-center gap-2 rounded-control px-1.5 hover:bg-sunken"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white" aria-hidden="true">{initials}</span>
        <span className="hidden pr-1 text-sm font-medium lg:inline">{user?.name}</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 top-12 z-40 w-64 rounded-card border border-line bg-surface shadow-overlay">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-sm font-semibold">{user?.name}</p>
            <p className="truncate text-xs text-muted">{user?.demo ? 'Demo visitor' : user?.email}</p>
            <p className="mt-1 text-xs text-muted">{humanize(user?.role)}</p>
          </div>
          <fieldset className="border-b border-line px-4 py-3">
            <legend className="float-left mb-2 w-full text-xs text-muted">Appearance</legend>
            <div className="clear-both grid grid-cols-3 gap-1 rounded-control bg-sunken p-1">
              {MODES.map(([value, label]) => (
                <label
                  key={value}
                  className={`cursor-pointer rounded px-2 py-1.5 text-center text-xs font-medium focus-within:outline focus-within:outline-2 focus-within:outline-primary ${
                    choice === value ? 'bg-surface text-fg shadow-raised' : 'text-muted hover:text-fg'
                  }`}
                >
                  <input type="radio" name="appearance" value={value} checked={choice === value} onChange={() => setChoice(value)} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="p-2">
            <button type="button" onClick={logout} className="flex h-10 w-full items-center gap-2 rounded-control px-2 text-sm hover:bg-sunken">
              <LogOut className="h-4 w-4" aria-hidden="true" /> {user?.demo ? 'Leave the demo' : 'Sign out'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserMenu;
