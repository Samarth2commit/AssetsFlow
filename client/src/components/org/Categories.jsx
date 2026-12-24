import React, { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Ellipsis, Pencil, Plus, Power } from 'lucide-react';
import api from '../../services/api';
import { plural } from '../../services/format';
import ConfirmationDialog from '../ConfirmationDialog';
import SearchBar from '../SearchBar';
import StatusBadge from '../StatusBadge';
import { Button, EmptyState, Input, Menu, Modal, Table, Textarea } from '../ui';
import { useListState, useSave } from './hooks';

const CategoryForm = ({ category, onClose }) => {
  const [form, setForm] = useState({
    name: category?.name ?? '', description: category?.description ?? '',
    warrantyMonths: category?.warrantyMonths ?? 0, depreciationYears: category?.depreciationYears ?? 0,
  });
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const save = useSave(() => {
    const body = { ...form, warrantyMonths: Number(form.warrantyMonths), depreciationYears: Number(form.depreciationYears) };
    return category ? api.put(`/api/categories/${category.id}`, body) : api.post('/api/categories', body);
  }, category ? 'Category saved' : 'Category added', onClose);
  return (
    <Modal isOpen onClose={onClose} title={category ? `Edit ${category.name}` : 'Add a category'}>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
        <Input label="Name" required minLength={2} maxLength={100} {...field('name')} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Usual warranty, months" type="number" min="0" step="1" required {...field('warrantyMonths')} />
          <Input label="Expected life, years" type="number" min="0" step="1" required hint="Shown as a bar on each asset." {...field('depreciationYears')} />
        </div>
        <Textarea label="Description" maxLength={500} {...field('description')} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Close</Button>
          <Button type="submit" variant="primary" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Modal>
  );
};

export const Categories = () => {
  const list = useListState();
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const { data, isPending } = useQuery({
    queryKey: ['categories', list.query],
    queryFn: async () => (await api.get('/api/categories', { params: list.query })).data,
    placeholderData: keepPreviousData,
  });
  const setStatus = useSave(({ id, status }) => api.patch(`/api/categories/${id}/status`, { status }), ({ status }) => (status === 'ACTIVE' ? 'Category is active again' : 'Category deactivated'), close);
  const item = dialog?.item;
  const orNone = (n, unit) => (n ? plural(n, unit) : <span className="text-muted">Not set</span>);

  const columns = [
    { key: 'name', label: 'Category', sortable: true, title: true, render: (c) => <span className="font-medium">{c.name}</span> },
    { key: 'warrantyMonths', label: 'Usual warranty', sortable: true, render: (c) => orNone(c.warrantyMonths, 'month') },
    { key: 'depreciationYears', label: 'Expected life', sortable: true, render: (c) => orNone(c.depreciationYears, 'year') },
    { key: 'status', label: 'Status', sortable: true, render: (c) => <StatusBadge status={c.status} /> },
    {
      key: 'actions', label: '', className: 'md:text-right',
      render: (c) => (
        <Menu
          variant="ghost" size="icon" icon={Ellipsis} aria-label={`Actions for ${c.name}`}
          items={[
            { label: 'Edit', icon: Pencil, onSelect: () => setDialog({ type: 'form', item: c }) },
            c.status === 'ACTIVE'
              ? { label: 'Deactivate', icon: Power, danger: true, onSelect: () => setDialog({ type: 'off', item: c }) }
              : { label: 'Activate', icon: Power, onSelect: () => setStatus.mutate({ id: c.id, status: 'ACTIVE' }) },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchBar value={list.query.search} onChange={list.setSearch} placeholder="Search categories" />
        <Button variant="primary" icon={Plus} onClick={() => setDialog({ type: 'form' })}>Add category</Button>
      </div>
      <Table columns={columns} data={data?.data} isLoading={isPending} pagination={data?.meta} {...list.table} empty={<EmptyState title="No categories found" />} />
      {dialog?.type === 'form' && <CategoryForm category={item} onClose={close} />}
      <ConfirmationDialog
        isOpen={dialog?.type === 'off'} onClose={close} isLoading={setStatus.isPending}
        onConfirm={() => setStatus.mutate({ id: item.id, status: 'INACTIVE' })}
        title={`Deactivate ${item?.name}?`} message="New assets can no longer use it. Existing assets keep it." confirmText="Deactivate"
      />
    </div>
  );
};

export default Categories;
