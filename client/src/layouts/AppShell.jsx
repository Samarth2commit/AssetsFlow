import React, { useCallback, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Menu as MenuIcon, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useDialog } from '../hooks/useDialog';
import Button from '../components/ui/Button';
import { Menu } from '../components/ui/Menu';
import { actionsFor } from '../components/shell/navigation';
import DemoBar from '../components/demo/DemoBar';
import CommandBar from '../components/shell/CommandBar';
import NotificationBell from '../components/shell/NotificationBell';
import { ThemeButton } from '../components/shell/Brand';
import Sidebar from '../components/shell/Sidebar';
import UserMenu from '../components/shell/UserMenu';

const shortcut = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';

const MobileMenu = ({ user, onClose }) => {
  const panelRef = useDialog(true, onClose);
  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <div onClick={onClose} className="fixed inset-0 bg-black/50" aria-hidden="true" />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label="Menu" tabIndex={-1} className="relative h-full w-72 max-w-[85vw] bg-surface shadow-overlay outline-none">
        <Sidebar user={user} onNavigate={onClose} />
        <Button variant="ghost" size="icon" icon={X} onClick={onClose} aria-label="Close menu" className="absolute right-2 top-2 !text-white hover:!bg-frame-hover" />
      </div>
    </div>
  );
};

/** The frame around every signed-in page. It stays mounted while pages change. */
export const AppShell = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  // Pages read filters from the URL when they mount. A new key makes a link to the page
  // you are already on take effect.
  const [visit, setVisit] = useState(0);
  const openLink = useCallback((path) => {
    navigate(path);
    setVisit((v) => v + 1);
  }, [navigate]);

  return (
    <div className="min-h-screen md:pl-sidebar print:!pl-0">
      <a href="#content" className="sr-only z-50 rounded-control bg-primary px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-2">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-sidebar border-r border-frame-hover md:block print:!hidden">
        <Sidebar user={user} />
      </aside>

      <header className="sticky top-0 z-30 flex h-shell items-center gap-1 border-b border-line bg-surface px-2 sm:px-4 lg:px-6 print:hidden">
        <Button variant="ghost" size="icon" icon={MenuIcon} onClick={() => setIsMenuOpen(true)} aria-label="Open menu" className="md:hidden" />
        <button
          type="button"
          onClick={() => setIsSearchOpen(true)}
          aria-keyshortcuts="Control+K Meta+K"
          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-control border border-line bg-canvas px-3 text-sm text-muted hover:border-line-strong sm:max-w-sm"
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate text-left">Search or jump to</span>
          <kbd className="hidden font-sans text-xs sm:block">{shortcut}</kbd>
        </button>
        <div className="ml-auto flex items-center gap-1">
          <div className="mr-1 hidden sm:block">
            <Menu
              variant="primary" size="sm" icon={Plus} items={actionsFor(user).map(({ label, icon, path }) => ({ label, icon, onSelect: () => openLink(path) }))}
            >
              New
            </Menu>
          </div>
          <ThemeButton />
          <NotificationBell onOpenLink={openLink} />
          <UserMenu />
        </div>
      </header>

      {user?.demo && <DemoBar onOpenLink={openLink} />}

      <main id="content" tabIndex={-1} className="outline-none">
        <Outlet key={visit} />
      </main>

      {isMenuOpen && <MobileMenu user={user} onClose={() => setIsMenuOpen(false)} />}
      <CommandBar isOpen={isSearchOpen} setIsOpen={setIsSearchOpen} onOpenLink={openLink} />
    </div>
  );
};

export default AppShell;
