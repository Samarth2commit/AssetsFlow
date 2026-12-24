import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import api from '../services/api';
import { errorMessage, formatSlot, humanize } from '../services/format';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import Page from '../layouts/Page';
import { Button, Card, EmptyState, ErrorState } from '../components/ui';
import { BookingDetails } from '../components/booking/BookingDetails';
import { BookingForm } from '../components/booking/BookingForm';
import { MonthGrid } from '../components/booking/MonthGrid';
import { ResourceForm } from '../components/booking/ResourceForm';
import { ResourcePicker } from '../components/booking/ResourcePicker';
import { TimeGrid } from '../components/booking/TimeGrid';
import { dayStart, daysFor, HOUR, nextSlot, snap, step } from '../components/booking/time';

const blockerOf = (r) => r.unavailableReason ?? (r.status !== 'ACTIVE' || !r.bookable ? `${r.name} is ${r.status === 'ACTIVE' ? 'not open for booking' : humanize(r.status).toLowerCase()}` : null);

const rangeLabel = (view, date, days) => {
  if (view === 'month') return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  if (view === 'day') return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const short = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `${short(days[0])} to ${short(days.at(-1))}`;
};

export const ResourceBooking = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const isManager = ['ADMIN', 'ASSET_MANAGER'].includes(user.role);

  // ?resource= picks the calendar, ?booking= opens one booking (from a notification), ?new=1 opens the form
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState(() => (window.matchMedia('(min-width: 768px)').matches ? 'week' : 'day'));
  const [date, setDate] = useState(() => dayStart(new Date()));
  const [openBooking, setOpenBooking] = useState(null);
  const [draft, setDraft] = useState(null);
  const [isAdding, setIsAdding] = useState(false);

  const { data: resources = [], error, isPending, refetch } = useQuery({
    queryKey: ['resources'],
    queryFn: async () => (await api.get('/api/resources', { params: { limit: 500, sortBy: 'name', order: 'asc' } })).data.data,
  });
  // A room is what people book most, so start with one
  const active = resources.find((r) => r.id === params.get('resource')) ?? resources.find((r) => /room/i.test(r.category)) ?? resources[0];
  const blocker = active && blockerOf(active);
  const pick = (id) => setParams({ resource: id }, { replace: true });

  const linkedId = params.get('booking');
  useEffect(() => {
    if (!linkedId) return;
    api.get(`/api/bookings/${linkedId}`).then(({ data: { data: b } }) => {
      setDate(dayStart(new Date(b.startDateTime)));
      setOpenBooking(b);
      setParams({ resource: b.resourceId }, { replace: true });
    }, (e) => addToast(errorMessage(e, 'That booking could not be opened'), 'error'));
  }, [linkedId, setParams, addToast]);

  const days = daysFor(view, date);
  const [start, end] = [days[0].toISOString(), dayStart(days.at(-1), 1).toISOString()];
  const options = { enabled: Boolean(active), placeholderData: keepPreviousData };
  // Everyone sees when something is taken. Titles and names come only with bookings this person may read.
  const { data: busy } = useQuery({
    ...options,
    queryKey: ['bookings', 'busy', active?.id, start, end],
    queryFn: async () => (await api.get('/api/bookings/availability', { params: { resourceId: active.id, start, end } })).data.data,
  });
  const { data: readable } = useQuery({
    ...options,
    queryKey: ['bookings', 'readable', active?.id, start, end],
    queryFn: async () => (await api.get('/api/bookings', { params: { resourceId: active.id, startDate: start, endDate: end, limit: 500 } })).data.data,
  });
  // The two answers can arrive apart. Show neither until both are here, so nothing flickers as "Booked".
  const entries = !busy || !readable ? [] : [
    ...readable.filter((b) => b.status !== 'CANCELLED').map((b) => ({ ...b, isOwn: b.employeeId === user.uuid })),
    ...busy.filter((slot) => !readable.some((b) => b.id === slot.id)).map((slot) => ({ ...slot, isPrivate: true })),
  ];
  const canManage = (b) => !b.isPrivate && (isManager || b.employeeId === user.uuid || b.createdBy === user.uuid);

  const create = (from, to) => {
    if (blocker) { addToast(blocker, 'error'); return; }
    if (to <= new Date()) { addToast('Choose a time that has not passed', 'error'); return; }
    const begin = from < new Date() ? snap(Date.now(), Math.ceil) : from;
    setDraft({ resourceId: active.id, start: begin, end: to > begin ? to : new Date(+begin + HOUR) });
  };
  const openNew = () => {
    const slot = nextSlot(date);
    setDraft({ resourceId: active && !blocker ? active.id : '', ...slot });
  };
  const openedNew = useRef(false);
  useEffect(() => {
    if (params.get('new') !== '1' || isPending || openedNew.current) return;
    openedNew.current = true;
    openNew();
  });

  const move = useMutation({
    mutationFn: ({ booking, from, to }) => api.patch(`/api/bookings/${booking.id}`, { startDateTime: from.toISOString(), endDateTime: to.toISOString() }),
    // Show it in its new place at once; the refetch below corrects it if the server refuses
    onMutate: async ({ booking, from, to }) => {
      await queryClient.cancelQueries({ queryKey: ['bookings'] });
      queryClient.setQueriesData({ queryKey: ['bookings', 'readable'] }, (list) => list?.map((b) => (
        b.id === booking.id ? { ...b, startDateTime: from.toISOString(), endDateTime: to.toISOString() } : b)));
    },
    onSuccess: (_, { booking, from, to }) => addToast(`${booking.title} moved to ${formatSlot(from, to)}`, 'success'),
    onError: (e, { booking, from, to }) => {
      const conflict = e.response?.status === 409 && e.response.data.errors?.[0];
      if (conflict?.start) setDraft({ booking, conflict, start: from, end: to, notes: booking.notes });
      else addToast(errorMessage(e, 'Could not move the booking'), 'error');
    },
    onSettled: () => { queryClient.invalidateQueries({ queryKey: ['bookings'] }); queryClient.invalidateQueries({ queryKey: ['home'] }); },
  });
  const drop = (booking, from, to) => {
    if (from < new Date()) addToast('Choose a time that has not passed', 'error');
    else move.mutate({ booking, from, to });
  };

  const reschedule = (booking) => { setOpenBooking(null); setDraft({ booking, start: booking.startDateTime, end: booking.endDateTime, notes: booking.notes }); };
  const repeat = (b) => {
    const from = new Date(b.startDateTime);
    do from.setDate(from.getDate() + 1); while (from < new Date());
    setOpenBooking(null);
    setDraft({ ...b, booking: undefined, start: from, end: new Date(+from + (new Date(b.endDateTime) - new Date(b.startDateTime))) });
  };
  const saved = (booking) => { setDraft(null); setDate(dayStart(new Date(booking.startDateTime))); pick(booking.resourceId); };

  return (
    <Page
      title="Bookings"
      description="Rooms, vehicles and shared items"
      actions={(
        <>
          {isManager && !user.demo && <Button onClick={() => setIsAdding(true)}>Add a room or item</Button>}
          <Button variant="primary" icon={Plus} onClick={openNew} disabled={!resources.length}>New booking</Button>
        </>
      )}
    >
      {error && !resources.length ? <Card><ErrorState message={errorMessage(error, 'Check your connection.')} onRetry={refetch} /></Card>
        : !isPending && !resources.length ? <Card><EmptyState title="Nothing can be booked yet">Rooms and shared items appear here once a manager adds them.</EmptyState></Card> : (
          <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
            <ResourcePicker resources={resources} activeId={active?.id} onPick={pick} isLoading={isPending} />
            <Card flush className="min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold">{active?.name ?? 'Loading'}</h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                    {active?.asset && <Link to={`/assets/${active.asset.id}`} className="asset-tag">{active.asset.assetTag}</Link>}
                    {[active?.location, active?.capacity && `${active.capacity} people`].filter(Boolean).join(', ')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div role="group" aria-label="View" className="flex rounded-control border border-line-strong p-0.5">
                    {['day', 'week', 'month'].map((v) => (
                      <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`h-8 rounded px-3 text-sm font-medium ${view === v ? 'bg-primary text-white' : 'text-muted hover:text-fg'}`}>{humanize(v)}</button>
                    ))}
                  </div>
                  <Button size="sm" onClick={() => setDate(dayStart(new Date()))}>Today</Button>
                  <div className="flex items-center">
                    <Button variant="ghost" size="icon" icon={ChevronLeft} aria-label={`Previous ${view}`} onClick={() => setDate(step(view, date, -1))} />
                    <span aria-live="polite" className="min-w-32 text-center text-sm font-medium">{rangeLabel(view, date, days)}</span>
                    <Button variant="ghost" size="icon" icon={ChevronRight} aria-label={`Next ${view}`} onClick={() => setDate(step(view, date, 1))} />
                  </div>
                </div>
              </div>
              {blocker && <p className="border-b border-warning-line bg-warning-soft px-4 py-2.5 text-sm text-warning">{blocker}. New bookings are closed.</p>}
              {view === 'month'
                ? <MonthGrid days={days} month={date.getMonth()} entries={entries} onPickDay={(d) => { setDate(d); setView('day'); }} />
                : <TimeGrid days={days} entries={entries} canMove={(b) => canManage(b) && b.status === 'UPCOMING'} onCreate={create} onMove={drop} onOpen={setOpenBooking} isReadOnly={Boolean(blocker) || !active} />}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-xs text-muted">
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-primary" aria-hidden="true" />Yours</span>
                {user.role !== 'EMPLOYEE' && <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-info-line bg-info-soft" aria-hidden="true" />Someone else's</span>}
                {!isManager && <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-dashed border-line-strong bg-sunken" aria-hidden="true" />Booked, details private</span>}
                {view !== 'month' && !blocker && <span className="hidden md:inline">Drag empty space to book. Drag a booking to move it.</span>}
                {view !== 'month' && !blocker && <span className="md:hidden">Tap a time to book it.</span>}
              </div>
            </Card>
          </div>
        )}

      {openBooking && <BookingDetails booking={openBooking} canManage={canManage(openBooking)} onClose={() => setOpenBooking(null)} onReschedule={reschedule} onRepeat={repeat} />}
      {draft && <BookingForm draft={draft} resources={resources.filter((r) => !blockerOf(r))} onClose={() => setDraft(null)} onSaved={saved} />}
      {isAdding && <ResourceForm onClose={() => setIsAdding(false)} onSaved={(r) => { setIsAdding(false); pick(r.id); }} />}
    </Page>
  );
};

export default ResourceBooking;
