import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import api from '../../services/api';
import { errorMessage, humanize, plural } from '../../services/format';
import { employeeLabel, fetchEmployees } from '../../services/lookups';
import { AssetTag, Button, Card, EmptyState, Input, Select, SkeletonRows } from '../ui';
import { useKits } from './Kits';

const optionLabel = (a) => [`${a.assetTag} ${a.name}`, humanize(a.condition), a.department?.name ?? 'Shared', a.location].filter(Boolean).join(', ');

/** One dropdown for each asset in the kit, already filled with the suggestion */
const KitChoices = ({ suggestions, employeeId, onDone }) => {
  const queryClient = useQueryClient();
  const [dueDate, setDueDate] = useState('');
  const [chosen, setChosen] = useState(() => suggestions.items.flatMap((item) =>
    Array.from({ length: item.quantity }, (_, i) => ({ item, number: i + 1, assetId: item.suggested[i] ?? '' }))));
  const picked = chosen.filter((c) => c.assetId);
  const allocate = useMutation({
    mutationFn: () => api.post('/api/onboarding', { employeeId, assetIds: picked.map((c) => c.assetId), expectedReturnDate: dueDate }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onDone(picked.map((c) => c.item.options.find((o) => o.id === c.assetId)));
    },
    // Someone else may have taken one, so offer what is free now
    onError: () => queryClient.invalidateQueries({ queryKey: ['kits', 'suggestions'] }),
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); allocate.mutate(); }} className="space-y-5">
      <ul className="space-y-4">
        {chosen.map((slot, index) => {
          const { item, number } = slot;
          const label = item.quantity > 1 ? `${item.category.name}, ${number} of ${item.quantity}` : item.category.name;
          return (
            <li key={`${item.category.id}-${number}`}>
              <Select
                label={label} value={slot.assetId} hint={item.options.length === 0 || (!slot.assetId && item.short > 0) ? 'Not enough good ones are free.' : undefined}
                onChange={(e) => setChosen(chosen.map((c, i) => (i === index ? { ...c, assetId: e.target.value } : c)))}
              >
                <option value="">Leave out for now</option>
                {item.options.map((o) => <option key={o.id} value={o.id} disabled={chosen.some((c, i) => i !== index && c.assetId === o.id)}>{optionLabel(o)}</option>)}
              </Select>
            </li>
          );
        })}
      </ul>
      <Input label="Due back" type="date" className="sm:max-w-56" hint="Leave empty if there is no return date." value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
      {allocate.error && <p role="alert" className="text-sm text-danger">{errorMessage(allocate.error, 'The assets could not be allocated.')} Nothing was allocated.</p>}
      <Button type="submit" variant="primary" icon={UserPlus} disabled={picked.length === 0} loading={allocate.isPending}>Allocate {plural(picked.length, 'asset')}</Button>
    </form>
  );
};

export const Onboard = () => {
  const [employeeId, setEmployeeId] = useState('');
  const [kitId, setKitId] = useState('');
  const [done, setDone] = useState(null);
  const { data: employees = [] } = useQuery({ queryKey: ['lookup', 'employees', undefined], queryFn: () => fetchEmployees() });
  const { data: kits = [], isSuccess } = useKits();
  const ready = Boolean(employeeId && kitId);
  const { data: suggestions, error, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ['kits', 'suggestions', kitId, employeeId],
    queryFn: async () => (await api.get(`/api/kits/${kitId}/suggestions`, { params: { employeeId } })).data.data,
    enabled: ready && !done, gcTime: 0,
  });
  const person = employees.find((e) => e.uuid === employeeId);

  if (done) {
    return (
      <Card title={`${person?.name} has ${plural(done.length, 'new asset')}`}>
        <ul className="divide-y divide-line">
          {done.map((a) => <li key={a.id} className="py-2 text-sm"><Link to={`/assets/${a.id}`} className="underline-offset-2 hover:underline"><AssetTag>{a.assetTag}</AssetTag> {a.name}</Link></li>)}
        </ul>
        <Button className="mt-4" variant="primary" onClick={() => { setDone(null); setEmployeeId(''); }}>Onboard someone else</Button>
      </Card>
    );
  }
  return (
    <div className="grid items-start gap-6 lg:grid-cols-5">
      <Card title="Who is joining" className="min-w-0 lg:col-span-2">
        <div className="space-y-4">
          <Select label="Person" hint="They need an account first." value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">Choose a person</option>
            {employees.map((e) => <option key={e.uuid} value={e.uuid}>{employeeLabel(e)}</option>)}
          </Select>
          <Select label="Kit" hint={isSuccess && kits.length === 0 ? 'Add a kit in the Kits tab first.' : undefined} value={kitId} onChange={(e) => setKitId(e.target.value)}>
            <option value="">Choose a kit</option>
            {kits.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </Select>
        </div>
      </Card>
      <Card title="Suggested assets" className="min-w-0 lg:col-span-3">
        {!ready && <EmptyState title="Choose a person and a kit">Free assets are suggested here. You can swap any of them.</EmptyState>}
        {error && <p role="alert" className="text-sm text-danger">{errorMessage(error, 'Suggestions could not be loaded.')}</p>}
        {ready && !suggestions && isFetching && <SkeletonRows rows={3} />}
        {ready && suggestions && <KitChoices key={`${kitId}-${employeeId}-${dataUpdatedAt}`} suggestions={suggestions} employeeId={employeeId} onDone={setDone} />}
      </Card>
    </div>
  );
};

export default Onboard;
