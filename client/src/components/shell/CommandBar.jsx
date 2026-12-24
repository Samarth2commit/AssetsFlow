import React, { useEffect, useId, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search, User } from 'lucide-react';
import api from '../../services/api';
import { fetchEmployees } from '../../services/lookups';
import { humanize } from '../../services/format';
import { useAuth } from '../../contexts/AuthContext';
import { useDialog } from '../../hooks/useDialog';
import { AssetTag } from '../ui/AssetTag';
import { actionsFor, searchablePagesFor } from './navigation';

const useDebounced = (value, delay = 180) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
};

const CommandBarPanel = ({ onClose, onOpenLink }) => {
  const { user } = useAuth();
  const panelRef = useDialog(true, onClose);
  const listId = useId();
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const query = useDebounced(text.trim());
  const canOpenPeople = user.role !== 'EMPLOYEE'; // employees cannot see other people's allocations
  const searching = query.length >= 2;

  // Both endpoints return only what this user may see
  const { data: found, isFetching } = useQuery({
    queryKey: ['command-search', user.uuid, query],
    queryFn: async () => {
      const [assets, people] = await Promise.all([
        api.get('/api/assets/search', { params: { q: query } }).then((r) => r.data.data),
        canOpenPeople ? fetchEmployees({ search: query }) : [],
      ]);
      return { assets: assets.slice(0, 6), people: people.slice(0, 4) };
    },
    enabled: searching,
    placeholderData: keepPreviousData,
  });

  const matches = (item) => item.label.toLowerCase().includes(text.trim().toLowerCase());
  const groups = [
    searching && {
      name: 'Assets',
      items: (found?.assets ?? []).map((a) => ({
        key: a.id, path: `/assets/${a.id}`, label: a.name, before: <AssetTag>{a.assetTag}</AssetTag>, after: humanize(a.status),
      })),
    },
    searching && {
      name: 'People',
      items: (found?.people ?? []).map((p) => ({
        key: p.uuid, path: `/allocations?search=${encodeURIComponent(p.name)}`, label: p.name, icon: User, after: p.department?.name,
      })),
    },
    { name: 'Actions', items: actionsFor(user.role).filter(matches).map((a) => ({ ...a, key: a.label })) },
    { name: 'Pages', items: searchablePagesFor(user.role).filter(matches).map((p) => ({ ...p, key: p.path })) },
  ].filter((g) => g && g.items.length);
  const flat = groups.flatMap((g) => g.items);
  const current = Math.min(active, flat.length - 1);

  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: 'nearest' });
  }, [current, listId]);

  const choose = (item) => {
    if (!item) return;
    onClose();
    onOpenLink(item.path);
  };
  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && flat.length) {
      event.preventDefault();
      setActive((current + step + flat.length) % flat.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(flat[current]);
    }
  };

  let index = -1;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:pt-[12vh]">
      <div onClick={onClose} className="fixed inset-0 bg-black/50" aria-hidden="true" />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label="Search and commands" className="relative w-full max-w-xl overflow-hidden rounded-card border border-line bg-surface shadow-overlay">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" />
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={flat.length ? `${listId}-${current}` : undefined}
            aria-label="Search assets, people and pages"
            placeholder={canOpenPeople ? 'Search assets, people and pages' : 'Search assets and pages'}
            value={text}
            onChange={(e) => { setText(e.target.value); setActive(0); }}
            onKeyDown={onKeyDown}
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
          <kbd className="hidden rounded border border-line px-1.5 py-0.5 font-sans text-xs text-muted sm:block">Esc</kbd>
        </div>
        <div id={listId} role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto p-2">
          {groups.map((group) => (
            <div key={group.name} role="group" aria-label={group.name}>
              <p className="px-3 pb-1 pt-3 text-xs text-muted" aria-hidden="true">{group.name}</p>
              {group.items.map((item) => {
                index += 1;
                const i = index;
                const Icon = item.icon;
                return (
                  <div
                    key={item.key}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === current}
                    onClick={() => choose(item)}
                    onMouseMove={() => i !== current && setActive(i)}
                    className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-3 py-2 text-sm ${i === current ? 'bg-primary-light' : ''}`}
                  >
                    {item.before ?? <Icon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />}
                    <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                    {item.after && <span className="shrink-0 text-xs text-muted">{item.after}</span>}
                  </div>
                );
              })}
            </div>
          ))}
          {flat.length === 0 && (
            <p role="status" className="px-3 py-8 text-center text-sm text-muted">
              {isFetching || query !== text.trim() ? 'Searching' : `Nothing found for "${text.trim()}"`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

/** Opens with Ctrl+K or ⌘K from anywhere in the app. */
export const CommandBar = ({ isOpen, setIsOpen, onOpenLink }) => {
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setIsOpen]);

  return isOpen ? <CommandBarPanel onClose={() => setIsOpen(false)} onOpenLink={onOpenLink} /> : null;
};

export default CommandBar;
