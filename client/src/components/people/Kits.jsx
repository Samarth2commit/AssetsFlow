import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import api from '../../services/api';
import { fetchCategories } from '../../services/lookups';
import ConfirmationDialog from '../ConfirmationDialog';
import { ActionModal } from '../asset/AssetForms';
import { useSave } from '../org/hooks';
import { Button, Card, EmptyState, Input, Select, SkeletonRows } from '../ui';

export const useKits = () => useQuery({ queryKey: ['kits'], queryFn: async () => (await api.get('/api/kits')).data.data });

const KitForm = ({ kit, onClose }) => {
  const { data: categories = [] } = useQuery({ queryKey: ['lookup', 'categories'], queryFn: fetchCategories });
  const [name, setName] = useState(kit?.name ?? '');
  const [description, setDescription] = useState(kit?.description ?? '');
  const [items, setItems] = useState(kit?.items.map(({ categoryId, quantity }) => ({ categoryId, quantity })) ?? [{ categoryId: '', quantity: 1 }]);
  const change = (index, changes) => setItems(items.map((item, i) => (i === index ? { ...item, ...changes } : item)));
  const submit = () => {
    const body = { name, description, items };
    return kit ? api.put(`/api/kits/${kit.id}`, body) : api.post('/api/kits', body);
  };
  return (
    <ActionModal title={kit ? 'Edit kit' : 'Add a kit'} submitLabel="Save" success="Kit saved" failure="The kit could not be saved" submit={submit} onClose={onClose}>
      <Input label="Name" required minLength={2} maxLength={80} placeholder="New developer" value={name} onChange={(e) => setName(e.target.value)} />
      <Input label="Description" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-medium">What is in it</legend>
        {items.map((item, i) => (
          <div key={i} className="flex gap-2">
            <Select aria-label={`Category ${i + 1}`} required className="min-w-0 flex-1" value={item.categoryId} onChange={(e) => change(i, { categoryId: e.target.value })}>
              <option value="">Choose a category</option>
              {categories.map((c) => <option key={c.id} value={c.id} disabled={items.some((other, j) => j !== i && other.categoryId === c.id)}>{c.name}</option>)}
            </Select>
            <Input aria-label={`Quantity ${i + 1}`} type="number" min="1" max="20" step="1" required className="w-20" value={item.quantity} onChange={(e) => change(i, { quantity: e.target.value })} />
            <Button size="icon" variant="ghost" icon={X} aria-label={`Remove line ${i + 1}`} disabled={items.length === 1} onClick={() => setItems(items.filter((_, j) => j !== i))} />
          </div>
        ))}
        <Button size="sm" variant="ghost" icon={Plus} onClick={() => setItems([...items, { categoryId: '', quantity: 1 }])}>Add a category</Button>
      </fieldset>
    </ActionModal>
  );
};

export const Kits = () => {
  const { data: kits, isPending } = useKits();
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const remove = useSave((id) => api.delete(`/api/kits/${id}`), 'Kit deleted', close, ['kits']);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">The usual equipment for a role, by category and quantity.</p>
        <Button variant="primary" icon={Plus} onClick={() => setDialog({ type: 'form' })}>Add kit</Button>
      </div>
      {isPending && <Card flush><SkeletonRows rows={3} /></Card>}
      {kits?.length === 0 && <Card><EmptyState title="No kits yet">Add one, such as “New developer” with one laptop, two monitors and one chair.</EmptyState></Card>}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {kits?.map((kit) => (
          <Card
            key={kit.id} title={kit.name}
            action={(
              <div className="-mr-2 flex">
                <Button size="icon" variant="ghost" icon={Pencil} aria-label={`Edit ${kit.name}`} onClick={() => setDialog({ type: 'form', kit })} />
                <Button size="icon" variant="ghost" icon={Trash2} aria-label={`Delete ${kit.name}`} onClick={() => setDialog({ type: 'delete', kit })} />
              </div>
            )}
          >
            {kit.description && <p className="mb-3 text-sm text-muted">{kit.description}</p>}
            <ul className="space-y-1.5 text-sm">
              {kit.items.map((i) => <li key={i.id} className="flex justify-between gap-3"><span>{i.category.name}</span><span className="tabular-nums text-muted">{i.quantity}</span></li>)}
            </ul>
          </Card>
        ))}
      </div>
      {dialog?.type === 'form' && <KitForm kit={dialog.kit} onClose={close} />}
      <ConfirmationDialog
        isOpen={dialog?.type === 'delete'} onClose={close} isLoading={remove.isPending} onConfirm={() => remove.mutate(dialog.kit.id)}
        title={`Delete ${dialog?.kit?.name}?`} message="Assets already allocated with it are not affected." confirmText="Delete"
      />
    </div>
  );
};

export default Kits;
