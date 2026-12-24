import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Drawer, Input, Select } from '../ui';

// Everything beyond the filters shown above the table
export const EXTRA_FILTERS = [
  'condition', 'isBookable', 'location', 'manufacturer', 'vendor', 'costMin', 'costMax',
  'purchaseDateStart', 'purchaseDateEnd', 'warrantyExpiryStart', 'warrantyExpiryEnd', 'showDeleted',
];

const VIEWS_KEY = 'asset_views';
const readViews = () => {
  try { return JSON.parse(localStorage.getItem(VIEWS_KEY)) ?? []; } catch { return []; }
};

/** Saved views live in this browser only. Each is a name and the page's query string. */
export const useSavedViews = () => {
  const [views, setViews] = useState(readViews);
  const store = (next) => {
    setViews(next);
    try { localStorage.setItem(VIEWS_KEY, JSON.stringify(next)); } catch { /* storage blocked: lasts until reload */ }
  };
  return {
    views,
    save: (name, query) => store([...views.filter((v) => v.name !== name), { name, query }]),
    remove: (name) => store(views.filter((v) => v.name !== name)),
  };
};

export const AssetFilterDrawer = ({ isOpen, onClose, values, onApply, onSaveView }) => {
  const { user } = useAuth();
  const [draft, setDraft] = useState(values);
  const [viewName, setViewName] = useState('');
  const field = (key) => ({ value: draft[key] ?? '', onChange: (e) => setDraft({ ...draft, [key]: e.target.value }) });
  const apply = (event) => {
    event.preventDefault();
    onApply(draft);
    if (viewName.trim()) onSaveView(viewName.trim(), draft);
    onClose();
  };
  return (
    <Drawer isOpen={isOpen} onClose={onClose} title="More filters">
      <form onSubmit={apply} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Select label="Condition" {...field('condition')}>
            <option value="">Any</option><option value="NEW">New</option><option value="GOOD">Good</option><option value="FAIR">Fair</option><option value="POOR">Poor</option><option value="DAMAGED">Damaged</option>
          </Select>
          <Select label="Sharing" {...field('isBookable')}>
            <option value="">Any</option><option value="true">Bookable</option><option value="false">For one person</option>
          </Select>
          <Input label="Location" {...field('location')} />
          <Input label="Manufacturer" {...field('manufacturer')} />
        </div>
        <Input label="Vendor" {...field('vendor')} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Cost from" type="number" min="0" {...field('costMin')} />
          <Input label="Cost to" type="number" min="0" {...field('costMax')} />
          <Input label="Bought from" type="date" {...field('purchaseDateStart')} />
          <Input label="Bought to" type="date" {...field('purchaseDateEnd')} />
          <Input label="Warranty ends from" type="date" {...field('warrantyExpiryStart')} />
          <Input label="Warranty ends to" type="date" {...field('warrantyExpiryEnd')} />
        </div>
        {['ADMIN', 'ASSET_MANAGER'].includes(user.role) && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={draft.showDeleted === 'true'} onChange={(e) => setDraft({ ...draft, showDeleted: e.target.checked ? 'true' : '' })} />
            Include deleted assets
          </label>
        )}
        <Input label="Save as a view" hint="Optional. Give it a name to reuse these filters on this device." maxLength={40} value={viewName} onChange={(e) => setViewName(e.target.value)} />
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={() => setDraft(Object.fromEntries(EXTRA_FILTERS.map((k) => [k, ''])))}>Clear</Button>
          <Button type="submit" variant="primary">Apply filters</Button>
        </div>
      </form>
    </Drawer>
  );
};
