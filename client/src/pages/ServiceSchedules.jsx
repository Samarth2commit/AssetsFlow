import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react';
import api from '../services/api';
import { every, formatDate, humanize, plural } from '../services/format';
import { fetchCategories } from '../services/lookups';
import Page from '../layouts/Page';
import ConfirmationDialog from '../components/ConfirmationDialog';
import { ActionModal } from '../components/asset/AssetForms';
import { useSave } from '../components/org/hooks';
import { useAuth } from '../contexts/AuthContext';
import { AssetTag, Badge, Button, EmptyState, Input, Menu, Select, Table, Textarea } from '../components/ui';

const ScheduleForm = ({ schedule, assetTag, onClose }) => {
  const { data: categories = [] } = useQuery({ queryKey: ['lookup', 'categories'], queryFn: fetchCategories });
  const [form, setForm] = useState({
    title: schedule?.title ?? '', instructions: schedule?.instructions ?? '',
    target: schedule?.asset || assetTag ? 'asset' : 'category', tag: schedule?.asset?.assetTag ?? assetTag ?? '', categoryId: schedule?.category?.id ?? '',
    intervalCount: schedule?.intervalCount ?? 6, intervalUnit: schedule?.intervalUnit ?? 'MONTH',
    nextDueDate: schedule?.nextDueDate.slice(0, 10) ?? '', priority: schedule?.priority ?? 'MEDIUM', isActive: schedule?.isActive ?? true,
  });
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const submit = async () => {
    const { target, tag, categoryId, ...rest } = form;
    const forWhat = target === 'asset' ? { assetId: (await api.get('/api/assets/lookup', { params: { code: tag } })).data.data.id } : { categoryId };
    const body = { ...rest, ...forWhat };
    return schedule ? api.put(`/api/schedules/${schedule.id}`, body) : api.post('/api/schedules', body);
  };
  return (
    <ActionModal title={schedule ? 'Edit service' : 'Add a service'} submitLabel="Save" success="Service saved" failure="The service could not be saved" submit={submit} onClose={onClose}>
      <Input label="Service" required minLength={2} maxLength={100} placeholder="Clean and test" {...field('title')} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="Applies to" {...field('target')}>
          <option value="category">Every asset in a category</option>
          <option value="asset">One asset</option>
        </Select>
        {form.target === 'asset'
          ? <Input label="Asset tag" required placeholder="AF-0012" {...field('tag')} />
          : (
            <Select label="Category" required {...field('categoryId')}>
              <option value="">Choose a category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input label="Repeat every" type="number" min="1" max="1000" step="1" required {...field('intervalCount')} />
        <Select label="Unit" {...field('intervalUnit')}>
          <option value="DAY">Days</option><option value="WEEK">Weeks</option><option value="MONTH">Months</option><option value="YEAR">Years</option>
        </Select>
        <Input label="Next due" type="date" required {...field('nextDueDate')} />
        <Select label="Priority" {...field('priority')}>
          {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => <option key={p} value={p}>{humanize(p)}</option>)}
        </Select>
      </div>
      <Textarea label="Instructions" maxLength={800} hint="Copied into every ticket." {...field('instructions')} />
      <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active</label>
    </ActionModal>
  );
};

export const ServiceSchedules = () => {
  const canEdit = !useAuth().user.demo;
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState(params.has('asset') && canEdit ? { type: 'form' } : null);
  const close = () => { setDialog(null); if (params.has('asset')) setParams({}, { replace: true }); };
  const { data, isPending } = useQuery({ queryKey: ['schedules'], queryFn: async () => (await api.get('/api/schedules')).data.data });
  const remove = useSave((id) => api.delete(`/api/schedules/${id}`), 'Service deleted', close, ['schedules', 'home']);

  const columns = [
    { key: 'title', label: 'Service', title: true, render: (s) => <span className="font-medium">{s.title}</span> },
    { key: 'for', label: 'For', render: (s) => (s.asset ? <Link to={`/assets/${s.asset.id}`} className="underline-offset-2 hover:underline"><AssetTag>{s.asset.assetTag}</AssetTag> {s.asset.name}</Link> : `${s.category.name}, ${plural(s.assetCount, 'asset')}`) },
    { key: 'repeat', label: 'Repeats', render: every },
    { key: 'next', label: 'Next due', render: (s) => (s.isActive ? formatDate(s.nextDueDate) : <Badge>Paused</Badge>) },
    { key: 'priority', label: 'Priority', render: (s) => humanize(s.priority) },
    canEdit && {
      key: 'actions', label: '', className: 'md:text-right',
      render: (s) => (
        <Menu
          variant="ghost" size="icon" icon={Ellipsis} aria-label={`Actions for ${s.title}`}
          items={[
            { label: 'Edit', icon: Pencil, onSelect: () => setDialog({ type: 'form', item: s }) },
            { label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDialog({ type: 'delete', item: s }) },
          ]}
        />
      ),
    },
  ].filter(Boolean);

  return (
    <Page
      title="Planned service" description="A repair ticket is made for each asset on the day its service is due"
      breadcrumbs={[{ label: 'Maintenance', path: '/maintenance' }, { label: 'Planned service' }]}
      actions={canEdit && <Button variant="primary" icon={Plus} onClick={() => setDialog({ type: 'form' })}>Add service</Button>}
    >
      <Table columns={columns} data={data} isLoading={isPending} empty={<EmptyState title="No planned service yet">Add one for an asset or a whole category, such as cleaning printers every 3 months.</EmptyState>} />
      {dialog?.type === 'form' && <ScheduleForm schedule={dialog.item} assetTag={params.get('asset')} onClose={close} />}
      <ConfirmationDialog
        isOpen={dialog?.type === 'delete'} onClose={close} isLoading={remove.isPending} onConfirm={() => remove.mutate(dialog.item.id)}
        title={`Delete ${dialog?.item?.title}?`} message="No more tickets are made. Tickets it already made stay in each asset's history." confirmText="Delete"
      />
    </Page>
  );
};

export default ServiceSchedules;
