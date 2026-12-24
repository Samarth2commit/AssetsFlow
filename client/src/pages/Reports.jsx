import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, Printer } from 'lucide-react';
import api from '../services/api';
import { saveFile } from '../services/files';
import { errorMessage, formatDate } from '../services/format';
import { fetchCategories, fetchDepartments } from '../services/lookups';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import Page from '../layouts/Page';
import { Bars, TimeColumns, WeekHeatmap } from '../components/reports/charts';
import RecordsDrawer from '../components/reports/RecordsDrawer';
import ReportCard from '../components/reports/ReportCard';
import { percent, stepName } from '../components/reports/values';
import { Button, ErrorState, Input, Select, SkeletonRows } from '../components/ui';

const TOP = 8;
const dayText = (date) => date.toLocaleDateString('en-CA');
const back = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return dayText(d); };
const RANGES = [
  { id: '30', label: 'Last 30 days', from: () => back(29) },
  { id: '90', label: 'Last 90 days', from: () => back(89) },
  { id: '365', label: 'Last 12 months', from: () => back(364) },
  { id: 'year', label: 'This year', from: () => `${new Date().getFullYear()}-01-01` },
];
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const NONE = { title: 'Nothing in this period', text: 'Choose a longer period or remove a filter.' };

const useFilters = () => {
  const [params, setParams] = useSearchParams();
  const range = params.get('range') ?? '365';
  const preset = RANGES.find((r) => r.id === range);
  const update = (changes) => {
    // Read the address itself: `params` can be one change behind when two fields change quickly.
    const next = new URLSearchParams(window.location.search);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setParams(next, { replace: true });
  };
  const query = {
    from: preset ? preset.from() : params.get('from') ?? undefined,
    to: preset ? dayText(new Date()) : params.get('to') ?? undefined,
    departmentId: params.get('department') ?? undefined, categoryId: params.get('category') ?? undefined, tz,
  };
  return { range: preset ? range : 'custom', query, update };
};

const Filters = ({ range, query, update, isHead }) => {
  const { data: departments = [] } = useQuery({ queryKey: ['lookup', 'departments'], queryFn: fetchDepartments, enabled: !isHead });
  const { data: categories = [] } = useQuery({ queryKey: ['lookup', 'categories'], queryFn: fetchCategories });
  const setRange = (id) => (id === 'custom' ? update({ range: 'custom', from: query.from, to: query.to }) : update({ range: id, from: null, to: null }));
  return (
    <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end print:hidden">
      <Select label="Period" className="col-span-2 sm:w-44" value={range} onChange={(e) => setRange(e.target.value)}>
        {RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        <option value="custom">Choose dates</option>
      </Select>
      {range === 'custom' && (
        <>
          <Input label="From" type="date" value={query.from ?? ''} max={query.to} onChange={(e) => e.target.value && update({ from: e.target.value })} />
          <Input label="To" type="date" value={query.to ?? ''} min={query.from} max={dayText(new Date())} onChange={(e) => e.target.value && update({ to: e.target.value })} />
        </>
      )}
      {!isHead && (
        <Select label="Department" className="sm:w-52" value={query.departmentId ?? ''} onChange={(e) => update({ department: e.target.value })}>
          <option value="">All departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          <option value="none">No department</option>
        </Select>
      )}
      <Select label="Category" className={isHead ? 'col-span-2 sm:w-52' : 'sm:w-52'} value={query.categoryId ?? ''} onChange={(e) => update({ category: e.target.value })}>
        <option value="">All categories</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
    </div>
  );
};

const Totals = ({ summary }) => (
  <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line shadow-raised lg:grid-cols-4">
    {[
      ['Utilization', percent(summary.utilization), 'in this period'],
      ['Assets in service', summary.inService.toLocaleString(), 'today'],
      ['Problems reported', summary.repairs.toLocaleString(), 'in this period'],
      ['Bookings', summary.bookings.toLocaleString(), 'in this period'],
    ].map(([label, value, when]) => (
      <div key={label} className="bg-surface p-4">
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="mt-1"><span className="text-2xl font-semibold">{value}</span> <span className="block text-xs text-muted sm:inline">{when}</span></dd>
      </div>
    ))}
  </dl>
);

export const Reports = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const { range, query, update } = useFilters();
  const [view, setView] = useState(null);
  const [saving, setSaving] = useState(false);
  const { data, error, isPending, isPlaceholderData, refetch } = useQuery({
    queryKey: ['reports', query],
    queryFn: async () => (await api.get('/api/reports', { params: query })).data.data,
    placeholderData: keepPreviousData,
  });

  const download = async (format, section) => {
    setSaving(true);
    try {
      await saveFile('/api/reports/export', { ...query, format, section });
    } catch {
      addToast('The file could not be made. Try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const open = (title, kind, params = {}) => setView({ title, kind, params: { ...query, ...params } });
  const goToAsset = (row) => navigate(`/assets/${row.id}`);
  const s = data?.sections;
  const card = (id, chart, empty = NONE, extra = {}) => <ReportCard section={s[id]} chart={chart} empty={empty} onDownload={download} {...extra} />;
  const top = (id, map) => s[id].rows.slice(0, TOP).map((r) => ({ id: r.id, ...map(r) }));
  const tagCell = (c, row) => (c.key === 'assetTag' ? <button type="button" onClick={() => goToAsset(row)} className="font-mono text-xs text-primary underline underline-offset-2">{row.assetTag}</button> : undefined);
  const countCell = (c, row) => (['held', 'overdue', 'given', 'returned'].includes(c.key) && row[c.key] > 0
    ? <button type="button" aria-label={`${c.label}, ${row.department}: ${row[c.key]}`} onClick={() => open(`${row.department}: ${c.label.toLowerCase()}`, 'department-allocations', { departmentId: row.id, state: c.key })} className="font-medium text-primary underline underline-offset-2">{row[c.key]}</button>
    : undefined);

  return (
    <Page
      title="Reports"
      actions={(
        <div className="flex gap-2 print:hidden">
          <Button icon={FileSpreadsheet} loading={saving} disabled={!data} onClick={() => download('xlsx')}>Excel</Button>
          <Button icon={Printer} disabled={!data} onClick={() => window.print()}>Print or PDF</Button>
        </div>
      )}
    >
      <Filters range={range} query={query} update={update} isHead={user?.role === 'DEPARTMENT_HEAD'} />
      {error && !data && <ErrorState message={errorMessage(error, 'Check your connection and try again.')} onRetry={refetch} />}
      {error && data && <p role="alert" className="text-sm text-danger">{errorMessage(error, 'These filters could not be used.')} The figures below are from before.</p>}
      {isPending && <SkeletonRows rows={6} />}
      {data && (
        <div className={`space-y-6 transition-opacity ${isPlaceholderData ? 'opacity-60' : ''}`} aria-busy={isPlaceholderData}>
          <p className="text-sm text-muted">{formatDate(data.filters.from)} to {formatDate(data.filters.to)}. {data.filters.department}, {data.filters.category.toLowerCase() === 'all categories' ? 'all categories' : data.filters.category}.</p>
          <Totals summary={data.summary} />
          {card('utilization', <TimeColumns rows={s.utilization.rows} unit={data.filters.unit} onOpen={(r) => open(`Allocated, ${stepName(r, data.filters.unit)}`, 'allocations', { from: r.from, to: r.to })} />)}
          <div className="grid items-start gap-6 lg:grid-cols-2 print:grid-cols-2 print:gap-4">
            {card('departments', <Bars max={1} rows={s.departments.rows.map((r) => ({ id: r.id, label: r.department, note: `${r.assets} assets`, value: r.utilization, shown: percent(r.utilization) }))} onOpen={(r) => open(`${r.label}: assets`, 'assets', { departmentId: r.id ?? 'none' })} />)}
            {card('bookings', s.bookings.rows.length > 0 && <WeekHeatmap rows={s.bookings.rows} onOpen={(r) => open(`${r.day} at ${r.time}`, 'bookings', { weekday: r.weekday, hour: r.hour })} />, { title: 'No bookings in this period', text: query.categoryId ? 'Only bookings of assets in this category are counted.' : 'Bookings appear here once people reserve rooms or shared items.' })}
            {card('most-used', <Bars rows={top('most-used', (r) => ({ label: r.name, note: r.assetTag, value: r.usedDays, shown: `${r.usedDays} days` }))} onOpen={goToAsset} action="Open the asset" />)}
            {card('idle', <Bars rows={top('idle', (r) => ({ label: r.name, note: r.assetTag, value: r.idleDays, shown: `${r.idleDays} days` }))} onOpen={goToAsset} action="Open the asset" />, { title: 'No idle assets', text: 'Everything available has been used in the last 30 days.' }, { renderCell: tagCell })}
            {card('repairs-by-category', <Bars rows={top('repairs-by-category', (r) => ({ label: r.category, value: r.repairs }))} onOpen={(r) => open(`${r.label}: problems reported`, 'repairs', { categoryId: r.id })} />, { title: 'No problems reported', text: 'Nothing was reported in this period.' })}
            {card('repairs-by-asset', <Bars rows={top('repairs-by-asset', (r) => ({ label: r.name, note: r.assetTag, value: r.repairs }))} onOpen={(r) => open(`${r.label}: problems reported`, 'repairs', { assetId: r.id })} />, { title: 'No problems reported', text: 'Nothing was reported in this period.' })}
          </div>
          {card('allocations', null, { title: 'No allocations', text: 'Nothing was held, given out or returned in this period.' }, { renderCell: countCell })}
          {card('health', null, { title: 'Every asset is healthy', text: 'Nothing in service scores below 75.' }, { renderCell: tagCell })}
          {card('service', null, { title: 'No planned service in the next 90 days', text: 'Add planned service from the Maintenance page.' }, { renderCell: tagCell })}
          {card('attention', null, { title: 'Nothing needs attention', text: 'No asset is in poor condition, often repaired or near the end of its life.' }, { renderCell: tagCell })}
        </div>
      )}
      <RecordsDrawer view={view} onClose={() => setView(null)} />
    </Page>
  );
};

export default Reports;
