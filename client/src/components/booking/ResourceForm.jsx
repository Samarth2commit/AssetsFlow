import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../services/api';
import { errorMessage } from '../../services/format';
import { fetchDepartments } from '../../services/lookups';
import { useToast } from '../../contexts/ToastContext';
import { Button, Drawer, Input, Select, Textarea } from '../ui';

const CATEGORIES = ['Meeting Rooms', 'Conference Rooms', 'Vehicles', 'Projectors', 'Shared Laptops', 'Shared Equipment'];

/** For rooms and other things that are not registered assets. Assets are shared from their own page. */
export const ResourceForm = ({ onClose, onSaved }) => {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', category: CATEGORIES[0], location: '', capacity: '', departmentId: '', description: '' });
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const { data: departments = [] } = useQuery({ queryKey: ['lookup', 'departments'], queryFn: fetchDepartments });
  const save = useMutation({
    mutationFn: () => api.post('/api/resources', { ...form, bookable: true, status: 'ACTIVE' }),
    onSuccess: ({ data }) => { queryClient.invalidateQueries({ queryKey: ['resources'] }); addToast(`${form.name} can now be booked`, 'success'); onSaved(data.data); },
    onError: (e) => addToast(errorMessage(e, 'Could not save'), 'error'),
  });
  return (
    <Drawer isOpen onClose={onClose} title="Add a room or item">
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
        <p className="text-sm text-muted">To share a registered asset instead, edit it and turn on "Share through Bookings".</p>
        <Input label="Name" required minLength={2} maxLength={100} {...field('name')} />
        <Select label="Category" {...field('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
        <Input label="Location" maxLength={100} {...field('location')} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="People it holds" type="number" min="1" {...field('capacity')} />
          <Select label="Department" {...field('departmentId')}>
            <option value="">Shared by all</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </div>
        <Textarea label="Description" maxLength={1000} {...field('description')} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Close</Button>
          <Button type="submit" variant="primary" loading={save.isPending}>Add</Button>
        </div>
      </form>
    </Drawer>
  );
};

export default ResourceForm;
