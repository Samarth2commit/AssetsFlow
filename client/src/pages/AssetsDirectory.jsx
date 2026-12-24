import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, CalendarDays, Copy, Download, Ellipsis, Package, Pencil, Plus, RefreshCw, SlidersHorizontal, Trash2, X } from 'lucide-react';
import api from '../services/api';
import { downloadQr, fileUrl } from '../services/files';
import { ASSET_TONES, errorMessage, formatDate, humanize } from '../services/format';
import { fetchCategories, fetchDepartments } from '../services/lookups';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import Page from '../layouts/Page';
import ConfirmationDialog from '../components/ConfirmationDialog';
import RegisterAssetDrawer from '../components/RegisterAssetDrawer';
import TransferAssetModal from '../components/TransferAssetModal';
import { AssetFilterDrawer, EXTRA_FILTERS, useSavedViews } from '../components/asset/AssetFilters';
import { AllocateModal, ChangeStatusModal, ReturnModal, statusOptions } from '../components/asset/AssetForms';
import { AssetTag, Badge, Button, Card, EmptyState, ErrorState, Input, Menu, Select, Table, Tabs } from '../components/ui';

const LIMIT = 15;
const STATUS_TABS = [
  { id: '', label: 'All' }, { id: 'AVAILABLE', label: 'Available' }, { id: 'ALLOCATED', label: 'Allocated' },
  { id: 'UNDER_MAINTENANCE', label: 'In repair' }, { id: 'RESERVED', label: 'Reserved' }, { id: 'LOST', label: 'Lost' }, { id: 'RETIRED', label: 'Retired' }, { id: 'DISPOSED', label: 'Disposed' },
];

const Thumb = ({ asset }) => {
  const photo = asset.documents?.find((d) => d.fileType === 'photo');
  return photo
    ? <img src={fileUrl(photo.fileUrl)} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded border border-line object-cover" />
    : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-line bg-sunken text-muted"><Package className="h-5 w-5" aria-hidden="true" /></span>;
};

export const AssetsDirectory = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const isManager = ['ADMIN', 'ASSET_MANAGER'].includes(user.role);
  const canEdit = isManager || user.role === 'DEPARTMENT_HEAD';
  const isDemo = Boolean(user.demo); // the server refuses changes to the register itself

  // The address bar holds every filter, so a view can be bookmarked or shared
  const [params, setParams] = useSearchParams();
  const get = (key) => params.get(key) ?? '';
  const update = (changes) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    next.delete('page');
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    return next;
  }, { replace: true });

  const [search, setSearch] = useState(get('search'));
  useEffect(() => {
    const timer = setTimeout(() => { if (search.trim() !== get('search')) update({ search: search.trim() }); }, 300);
    return () => clearTimeout(timer);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps -- only typing starts a search

  const [dialog, setDialog] = useState(get('new') === '1' && canEdit && !isDemo ? { type: 'form' } : null); // { type, asset }
  const [isFiltering, setIsFiltering] = useState(false);
  const { views, save, remove } = useSavedViews();
  const close = () => setDialog(null);

  const page = Number(get('page')) || 1;
  const filters = Object.fromEntries([...params].filter(([key]) => !['page', 'new'].includes(key)));
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['assets', filters, page],
    queryFn: async () => (await api.get('/api/assets', { params: { ...filters, page, limit: LIMIT } })).data,
    placeholderData: keepPreviousData,
  });
  const { data: categories = [] } = useQuery({ queryKey: ['lookup', 'categories'], queryFn: fetchCategories });
  const { data: departments = [] } = useQuery({ queryKey: ['lookup', 'departments'], queryFn: fetchDepartments });

  const useAction = (mutationFn, success) => useMutation({
    mutationFn,
    onSuccess: (res) => { addToast(success(res), 'success'); close(); },
    onError: (e) => { addToast(errorMessage(e, 'That did not go through. Try again.'), 'error'); close(); },
    onSettled: () => queryClient.invalidateQueries(),
  });
  const duplicate = useAction((asset) => api.post(`/api/assets/${asset.id}/duplicate`), (res) => `Copied as ${res.data.data.assetTag}`);
  const del = useAction((asset) => api.delete(`/api/assets/${asset.id}`), () => 'Asset deleted');

  const rowMenu = (asset) => {
    const show = (type) => () => setDialog({ type, asset });
    const allocation = asset.allocations?.[0];
    return [
      canEdit && !isDemo && { label: 'Edit', icon: Pencil, onSelect: show('form') },
      canEdit && allocation && allocation.status !== 'TRANSFER_PENDING' && { label: 'Transfer', icon: ArrowLeftRight, onSelect: show('transfer') },
      canEdit && !isDemo && statusOptions(asset).length > 0 && { label: 'Change status', icon: RefreshCw, onSelect: show('status') },
      { label: 'Download QR', icon: Download, onSelect: () => downloadQr(asset.id, asset.assetTag).catch(() => addToast('Could not download the QR code', 'error')) },
      isManager && !isDemo && { label: 'Duplicate', icon: Copy, onSelect: () => duplicate.mutate(asset) },
      isManager && !isDemo && { label: 'Delete', icon: Trash2, danger: true, disabled: asset.status !== 'AVAILABLE', hint: asset.status === 'AVAILABLE' ? undefined : 'Only available assets can be deleted', onSelect: show('delete') },
    ].filter(Boolean);
  };

  /** The one thing people most often do next with this asset */
  const mainAction = (asset) => {
    if (asset.deletedAt) return null;
    if (asset.isBookable && asset.resource && asset.status === 'AVAILABLE') {
      return <Button size="sm" icon={CalendarDays} to={`/resource-booking?resource=${asset.resource.id}`} aria-label={`Book ${asset.assetTag}`}>Book</Button>;
    }
    if (canEdit && asset.status === 'AVAILABLE') return <Button size="sm" onClick={() => setDialog({ type: 'allocate', asset })} aria-label={`Allocate ${asset.assetTag}`}>Allocate</Button>;
    if (isManager && asset.allocations?.length) return <Button size="sm" onClick={() => setDialog({ type: 'return', asset })} aria-label={`Return ${asset.assetTag}`}>Return</Button>;
    return null;
  };

  const columns = [
    {
      key: 'name', label: 'Asset', sortable: true, title: true,
      render: (a) => (
        <div className="flex items-center gap-3">
          <Thumb asset={a} />
          <div className="min-w-0">
            <Link to={`/assets/${a.id}`} className="block max-w-72 truncate font-medium underline-offset-2 hover:underline">{a.name}</Link>
            <span className="mt-0.5 flex items-center gap-2"><AssetTag>{a.assetTag}</AssetTag>{a.isBookable && <span className="text-xs text-muted">Shared</span>}</span>
          </div>
        </div>
      ),
    },
    { key: 'status', label: 'Status', sortable: true, render: (a) => (a.deletedAt ? <Badge>Deleted</Badge> : <Badge tone={ASSET_TONES[a.status]}>{humanize(a.status)}</Badge>) },
    {
      key: 'holder', label: 'Held by',
      render: (a) => {
        const due = a.allocations?.[0]?.expectedReturnDate;
        return a.allocatedTo
          ? <div>{a.allocatedTo.name}{due && <span className="block text-xs text-muted">Due {formatDate(due)}</span>}</div>
          : <span className="text-muted">No one</span>;
      },
    },
    {
      key: 'location', label: 'Location',
      render: (a) => <div>{a.location || 'Not recorded'}<span className="block text-xs text-muted">{a.department?.name ?? 'No department'}</span></div>,
    },
    { key: 'category', label: 'Category', className: 'max-md:!hidden md:hidden 2xl:table-cell', render: (a) => a.category?.name },
    {
      key: 'actions', label: '', className: 'md:text-right',
      render: (a) => (
        <div className="flex w-full items-center justify-end gap-1">
          {mainAction(a)}
          {!a.deletedAt && <Menu variant="ghost" size="icon" icon={Ellipsis} aria-label={`More actions for ${a.assetTag}`} items={rowMenu(a)} />}
        </div>
      ),
    },
  ];

  const extraCount = EXTRA_FILTERS.filter((key) => get(key)).length;
  const isFiltered = Object.keys(filters).some((key) => !['sortBy', 'order'].includes(key));
  const reset = () => { setSearch(''); setParams({}, { replace: true }); };
  const target = dialog?.asset;

  return (
    <Page
      title="Assets"
      description={data ? `${data.meta.total} ${isFiltered ? 'match your filters' : 'in total'}` : 'Loading'}
      actions={canEdit && !isDemo && <Button variant="primary" icon={Plus} onClick={() => setDialog({ type: 'form' })}>Register asset</Button>}
    >
      <div className="space-y-3">
        <Tabs label="Status" items={STATUS_TABS} value={get('status')} onChange={(status) => update({ status })} />
        <div className="grid grid-cols-2 gap-2 lg:flex lg:items-center">
          <Input type="search" aria-label="Search assets" placeholder="Name, tag, serial number or location" value={search} onChange={(e) => setSearch(e.target.value)} className="col-span-2 lg:w-80" />
          <Select aria-label="Category" value={get('categoryId')} onChange={(e) => update({ categoryId: e.target.value })} className="lg:w-48">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          {user.role !== 'DEPARTMENT_HEAD' && (
            <Select aria-label="Department" value={get('departmentId')} onChange={(e) => update({ departmentId: e.target.value })} className="lg:w-48">
              <option value="">All departments</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          )}
          <Button icon={SlidersHorizontal} onClick={() => setIsFiltering(true)}>More filters{extraCount > 0 && ` (${extraCount})`}</Button>
          {isFiltered && <Button variant="ghost" icon={X} onClick={reset}>Clear</Button>}
        </div>
        {views.length > 0 && (
          <ul aria-label="Saved views" className="flex flex-wrap gap-2">
            {views.map((view) => (
              <li key={view.name} className="flex items-center rounded-control border border-line bg-surface text-sm">
                <button type="button" onClick={() => { setSearch(new URLSearchParams(view.query).get('search') ?? ''); setParams(view.query, { replace: true }); }} className="h-9 px-3 hover:underline">{view.name}</button>
                <button type="button" onClick={() => remove(view.name)} aria-label={`Remove view ${view.name}`} className="flex h-9 w-9 items-center justify-center text-muted hover:text-fg"><X className="h-4 w-4" aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && !data ? <Card><ErrorState message={errorMessage(error, 'Check your connection.')} onRetry={refetch} /></Card> : (
        <Table
          columns={columns}
          data={data?.data}
          isLoading={isPending}
          pagination={data?.meta}
          sortBy={get('sortBy')}
          sortOrder={get('order') || 'desc'}
          onSort={(sortBy, order) => update({ sortBy, order })}
          onPageChange={(p) => setParams((prev) => { const next = new URLSearchParams(prev); next.set('page', p); return next; })}
          empty={isFiltered
            ? <EmptyState title="No assets match" action={<Button onClick={reset}>Clear filters</Button>}>Try a different search or remove a filter.</EmptyState>
            : <EmptyState title="No assets yet">Registered assets appear here.</EmptyState>}
        />
      )}

      {isFiltering && (
        <AssetFilterDrawer
          isOpen
          onClose={() => setIsFiltering(false)}
          values={filters}
          onApply={(draft) => update(Object.fromEntries(EXTRA_FILTERS.map((k) => [k, draft[k]])))}
          onSaveView={(name, draft) => save(name, new URLSearchParams(Object.entries({ ...filters, ...draft }).filter(([, v]) => v)).toString())}
        />
      )}
      {dialog?.type === 'form' && <RegisterAssetDrawer isOpen onClose={close} assetId={target?.id ?? null} onSuccess={() => queryClient.invalidateQueries()} />}
      {dialog?.type === 'allocate' && <AllocateModal asset={target} onClose={close} />}
      {dialog?.type === 'return' && <ReturnModal asset={target} onClose={close} />}
      {dialog?.type === 'status' && <ChangeStatusModal asset={target} onClose={close} />}
      {dialog?.type === 'transfer' && <TransferAssetModal assetName={target.name} holderName={target.allocatedTo?.name} allocation={target.allocations[0]} onClose={close} />}
      <ConfirmationDialog
        isOpen={dialog?.type === 'delete'}
        onClose={close}
        onConfirm={() => del.mutate(target)}
        isLoading={del.isPending}
        title={`Delete ${target?.assetTag}?`}
        message={`${target?.name} will be hidden from lists, and any bookings for it will be cancelled. Its history is kept.`}
        confirmText="Delete asset"
      />
    </Page>
  );
};

export default AssetsDirectory;
