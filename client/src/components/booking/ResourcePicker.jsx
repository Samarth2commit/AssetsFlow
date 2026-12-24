import React, { useState } from 'react';
import { Car, DoorOpen, Laptop, Monitor } from 'lucide-react';
import { Card, EmptyState, Input, Select, SkeletonRows } from '../ui';

const iconFor = (category) => {
  if (/room/i.test(category)) return DoorOpen;
  if (/vehicle|car/i.test(category)) return Car;
  return /laptop/i.test(category) ? Laptop : Monitor;
};

/** A searchable list beside the calendar on wide screens, one dropdown above it on phones. */
export const ResourcePicker = ({ resources, activeId, onPick, isLoading }) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const text = search.trim().toLowerCase();
  const shown = resources.filter((r) => (!category || r.category === category)
    && [r.name, r.location, r.category, r.asset?.assetTag].some((v) => v?.toLowerCase().includes(text)));

  return (
    <>
      <Select label="Room or item" className="lg:hidden" value={activeId ?? ''} onChange={(e) => onPick(e.target.value)}>
        {resources.map((r) => <option key={r.id} value={r.id}>{r.name}{r.location ? `, ${r.location}` : ''}</option>)}
      </Select>
      <Card title="Rooms and items" count={resources.length} flush className="hidden lg:block">
        <div className="space-y-2 border-b border-line p-3">
          <Input type="search" aria-label="Search rooms and items" placeholder="Name, tag or location" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {[...new Set(resources.map((r) => r.category))].sort().map((c) => <option key={c}>{c}</option>)}
          </Select>
        </div>
        {isLoading ? <SkeletonRows rows={4} /> : shown.length === 0 ? <EmptyState title="Nothing matches" /> : (
          <ul className="max-h-[27rem] divide-y divide-line overflow-y-auto">
            {shown.map((r) => {
              const Icon = iconFor(r.category);
              const isActive = r.id === activeId;
              return (
                <li key={r.id}>
                  <button type="button" aria-pressed={isActive} onClick={() => onPick(r.id)} className={`flex w-full gap-3 border-l-4 px-3 py-2.5 text-left text-sm outline-offset-[-3px] ${isActive ? 'border-primary bg-primary-light' : 'border-transparent hover:bg-sunken'}`}>
                    <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${isActive ? 'text-primary' : 'text-muted'}`} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.name}</span>
                      <span className="block truncate text-xs text-muted">{r.location || r.category}</span>
                      {(r.unavailableReason || r.status !== 'ACTIVE') && <span className="block text-xs text-warning">Not available now</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
};

export default ResourcePicker;
