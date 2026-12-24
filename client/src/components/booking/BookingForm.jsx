import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../services/api';
import { errorMessage, formatSlot } from '../../services/format';
import { employeeLabel, fetchDepartments, fetchEmployees } from '../../services/lookups';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { Button, Drawer, Input, Select, Textarea } from '../ui';
import { toFields } from './time';

const isManager = (user) => ['ADMIN', 'ASSET_MANAGER'].includes(user.role);

/**
 * New booking, or a new time for an existing one when `draft.booking` is set.
 * `draft` is { booking, conflict, resourceId, start, end, title, purpose, notes, employeeId }.
 */
export const BookingForm = ({ draft, resources, onClose, onSaved }) => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const { booking } = draft;
  const [from, to] = [toFields(draft.start), toFields(draft.end)];
  const [form, setForm] = useState({
    resourceId: draft.resourceId, title: draft.title ?? '', purpose: draft.purpose ?? '', notes: draft.notes ?? '',
    employeeId: draft.employeeId ?? user.uuid, departmentId: '',
    startDate: from.date, startTime: from.time, endDate: to.date, endTime: to.time,
  });
  const [conflict, setConflict] = useState(draft.conflict ?? null);
  const [error, setError] = useState('');
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  const booksForOthers = user.role !== 'EMPLOYEE' && !booking;
  const { data: employees } = useQuery({
    queryKey: ['lookup', 'employees', 'bookable', user.departmentId],
    queryFn: () => fetchEmployees(user.role === 'DEPARTMENT_HEAD' ? { departmentId: user.departmentId } : undefined),
    enabled: booksForOthers,
  });
  // A booking uses the person's own department. Managers choose one only for people who have none.
  const needsDepartment = !booking && isManager(user) && Boolean(employees) && !employees.find((e) => e.uuid === form.employeeId)?.departmentId;
  const { data: departments = [] } = useQuery({ queryKey: ['lookup', 'departments'], queryFn: fetchDepartments, enabled: needsDepartment });

  const save = useMutation({
    mutationFn: (times) => (booking
      ? api.patch(`/api/bookings/${booking.id}`, { ...times, notes: form.notes })
      : api.post('/api/bookings', {
        ...times, resourceId: form.resourceId, employeeId: form.employeeId, title: form.title, purpose: form.purpose, notes: form.notes,
        ...(needsDepartment ? { departmentId: form.departmentId } : {}),
      })),
    onSuccess: ({ data }) => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      addToast(booking ? 'Booking moved' : 'Booked', 'success');
      onSaved(data.data);
    },
    onError: (e) => {
      const clash = e.response?.status === 409 && e.response.data.errors?.[0];
      if (clash?.start) setConflict(clash);
      else setError(errorMessage(e, 'That did not go through. Try again.'));
    },
  });

  const submit = (event) => {
    event.preventDefault();
    setConflict(null);
    const start = new Date(`${form.startDate}T${form.startTime}`);
    const end = new Date(`${form.endDate}T${form.endTime}`);
    if (end <= start) { setError('The end must be after the start.'); return; }
    setError('');
    save.mutate({ startDateTime: start.toISOString(), endDateTime: end.toISOString() });
  };

  const takeSuggestion = () => {
    const [start, end] = [toFields(conflict.suggestedStart), toFields(conflict.suggestedEnd)];
    setForm({ ...form, startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time });
    setConflict(null);
  };

  return (
    <Drawer isOpen onClose={onClose} title={booking ? 'Reschedule booking' : 'New booking'}>
      <form onSubmit={submit} className="space-y-4">
        {booking && <p className="text-sm"><span className="font-medium">{booking.title}</span>, {booking.resource.name}<span className="block text-muted">Now {formatSlot(booking.startDateTime, booking.endDateTime)}</span></p>}
        {conflict && (
          <div role="alert" className="space-y-2 rounded-control border border-warning-line bg-warning-soft p-3 text-sm text-warning">
            <p className="font-medium">That time is taken.</p>
            <p>{conflict.title ? `"${conflict.title}" by ${conflict.bookedBy}, ` : 'Booked '}{formatSlot(conflict.start, conflict.end)}.</p>
            <p>Next free: {formatSlot(conflict.suggestedStart, conflict.suggestedEnd)}.</p>
            <Button size="sm" onClick={takeSuggestion}>Use the next free time</Button>
          </div>
        )}
        {error && <p role="alert" className="rounded-control border border-danger-line bg-danger-soft p-3 text-sm text-danger">{error}</p>}

        {!booking && (
          <>
            <Select label="What" required {...field('resourceId')}>
              <option value="">Choose a room or item</option>
              {resources.map((r) => <option key={r.id} value={r.id}>{r.name}{r.asset ? ` (${r.asset.assetTag})` : ''}</option>)}
            </Select>
            <Input label="Title" required minLength={2} maxLength={100} {...field('title')} />
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Input label="Start date" type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value, endDate: form.endDate === form.startDate || form.endDate < e.target.value ? e.target.value : form.endDate })} />
          <Input label="Start time" type="time" required {...field('startTime')} />
          <Input label="End date" type="date" required min={form.startDate} {...field('endDate')} />
          <Input label="End time" type="time" required {...field('endTime')} />
        </div>
        {!booking && <Textarea label="Purpose" rows={2} required minLength={2} maxLength={1000} {...field('purpose')} />}
        {booksForOthers && (
          <Select label="Booked for" required {...field('employeeId')}>
            {!employees?.some((e) => e.uuid === user.uuid) && <option value={user.uuid}>{user.name}</option>}
            {employees?.map((e) => <option key={e.uuid} value={e.uuid}>{employeeLabel(e)}</option>)}
          </Select>
        )}
        {needsDepartment && (
          <Select label="Department" hint="This person has no department, so choose one for the booking." required {...field('departmentId')}>
            <option value="">Choose a department</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        )}
        <Textarea label="Notes" rows={2} maxLength={1000} {...field('notes')} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Close</Button>
          <Button type="submit" variant="primary" loading={save.isPending}>{booking ? 'Save new time' : 'Book'}</Button>
        </div>
      </form>
    </Drawer>
  );
};

export default BookingForm;
