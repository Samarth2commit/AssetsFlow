import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CircleCheck, UserMinus } from 'lucide-react';
import api from '../../services/api';
import { errorMessage, formatDate, formatSlot, humanize, plural } from '../../services/format';
import { employeeLabel, fetchEmployees } from '../../services/lookups';
import { useAuth } from '../../contexts/AuthContext';
import ConfirmationDialog from '../ConfirmationDialog';
import { ActionModal, ReturnModal } from '../asset/AssetForms';
import { useSave } from '../org/hooks';
import { AssetTag, Badge, Button, Card, EmptyState, ErrorState, Input, Select, SkeletonRows, Table } from '../ui';

const REFRESH = ['offboarding', 'home', 'bookings', 'employees'];
const STATES = {
  HELD: { tone: 'warning', label: 'Still held' }, RETURN_REQUESTED: { tone: 'info', label: 'Return waiting for approval' },
  RETURNED: { tone: 'success', label: 'Returned' }, TRANSFERRED: { tone: 'success', label: 'Passed on' }, LOST: { tone: 'danger', label: 'Lost' },
};

const StartModal = ({ initial, onClose, onStarted }) => {
  const { user } = useAuth();
  const [employeeId, setEmployeeId] = useState(initial ?? '');
  const [lastDay, setLastDay] = useState('');
  const { data: employees = [] } = useQuery({ queryKey: ['lookup', 'employees', undefined], queryFn: () => fetchEmployees() });
  return (
    <ActionModal
      title="Offboard someone" submitLabel="Start" success="Offboarding started" failure="Offboarding could not be started" onClose={onClose}
      submit={async () => onStarted((await api.post('/api/offboarding', { employeeId, lastDay })).data.data.id)}
    >
      <Select label="Person" required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
        <option value="">Choose a person</option>
        {employees.filter((e) => e.uuid !== user.uuid).map((e) => <option key={e.uuid} value={e.uuid}>{employeeLabel(e)}</option>)}
      </Select>
      <Input label="Last day" type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
      <p className="text-sm text-muted">This lists what they hold, their bookings and open requests. Nothing changes for them yet.</p>
    </ActionModal>
  );
};

const Row = ({ title, detail, children }) => (
  <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-sm">
    <div className="min-w-0 flex-1 basis-52"><p className="font-medium">{title}</p>{detail && <p className="mt-0.5 text-muted">{detail}</p>}</div>
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </li>
);
const assetLink = (a) => <Link to={`/assets/${a.id}`} className="underline-offset-2 hover:underline"><AssetTag>{a.assetTag}</AssetTag> {a.name}</Link>;

const Checklist = ({ id, onBack }) => {
  const { user } = useAuth();
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const { data, error, refetch } = useQuery({ queryKey: ['offboarding', id], queryFn: async () => (await api.get(`/api/offboarding/${id}`)).data.data, refetchOnMount: 'always' });
  const cancelBooking = useSave((bookingId) => api.patch(`/api/bookings/${bookingId}/cancel`), 'Booking cancelled', null, REFRESH);
  const finish = useSave(() => api.post(`/api/offboarding/${id}/complete`), 'Offboarding finished', null, REFRESH);
  const undo = useSave(() => api.delete(`/api/offboarding/${id}`), 'Offboarding removed', onBack, REFRESH);
  const deactivate = useSave(() => api.patch(`/api/employees/${data.employee.uuid}/status`, { status: 'INACTIVE' }), 'Account deactivated', close, REFRESH);

  if (!data) return <Card flush>{error ? <ErrorState message={errorMessage(error, 'Check your connection.')} onRetry={refetch} /> : <SkeletonRows rows={5} />}</Card>;
  const { employee, items, bookings, transfers, repairs, waiting, completedAt } = data;
  const settled = items.filter((i) => !['HELD', 'RETURN_REQUESTED'].includes(i.state)).length;

  return (
    <div className="space-y-6">
      <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={onBack}>All offboarding</Button>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">{employee.name}</h2>
            <p className="text-sm text-muted">{employee.department?.name ?? 'No department'}{data.lastDay && `, last day ${formatDate(data.lastDay)}`}</p>
            <p className="mt-2 text-sm">{completedAt ? `Finished ${formatDate(completedAt)}.` : waiting ? `${plural(waiting, 'thing')} left to settle.` : 'Everything is settled.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!completedAt && <Button onClick={() => setDialog({ type: 'undo' })}>Remove</Button>}
            {!completedAt && <Button variant="primary" icon={CircleCheck} disabled={waiting > 0} loading={finish.isPending} onClick={() => finish.mutate()}>Finish</Button>}
            {completedAt && employee.status === 'ACTIVE' && user.role === 'ADMIN' && <Button variant="danger" icon={UserMinus} onClick={() => setDialog({ type: 'deactivate' })}>Deactivate account</Button>}
            {completedAt && employee.status !== 'ACTIVE' && <Badge>Account deactivated</Badge>}
          </div>
        </div>
      </Card>
      {completedAt && employee.status === 'ACTIVE' && user.role !== 'ADMIN' && <p className="text-sm text-muted">Ask an Admin to deactivate the account.</p>}

      <Card title="Assets" count={`${settled} of ${items.length} settled`} flush>
        {items.length === 0 ? <EmptyState title="They hold no assets" /> : (
          <ul className="divide-y divide-line">
            {items.map((i) => (
              <Row key={i.allocationId} title={assetLink(i.asset)} detail={[i.returnedDate && formatDate(i.returnedDate), i.condition && `condition ${humanize(i.condition).toLowerCase()}`, i.to && `now with ${i.to.name}`].filter(Boolean).join(', ')}>
                <Badge tone={STATES[i.state].tone}>{STATES[i.state].label}</Badge>
                {i.state === 'HELD' && <Button size="sm" aria-label={`Return ${i.asset.assetTag}`} onClick={() => setDialog({ type: 'return', item: i })}>Return</Button>}
                {i.state === 'RETURN_REQUESTED' && <Button size="sm" to="/allocations/returns" aria-label={`Review the return of ${i.asset.assetTag}`}>Review</Button>}
              </Row>
            ))}
          </ul>
        )}
      </Card>
      {!completedAt && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Card className="min-w-0" title="Future bookings" count={bookings.length} flush>
            {bookings.length === 0 ? <EmptyState title="No bookings ahead" /> : (
              <ul className="divide-y divide-line">
                {bookings.map((b) => (
                  <Row key={b.id} title={`${b.resource.name}: ${b.title}`} detail={formatSlot(b.startDateTime, b.endDateTime)}>
                    <Button size="sm" aria-label={`Cancel ${b.title}, ${formatSlot(b.startDateTime, b.endDateTime)}`} loading={cancelBooking.isPending && cancelBooking.variables === b.id} onClick={() => cancelBooking.mutate(b.id)}>Cancel booking</Button>
                  </Row>
                ))}
              </ul>
            )}
          </Card>
          <Card className="min-w-0" title="Open requests" count={transfers.length + repairs.length} flush>
            {transfers.length + repairs.length === 0 ? <EmptyState title="No open requests" /> : (
              <ul className="divide-y divide-line">
                {transfers.map((t) => <Row key={t.id} title={assetLink(t.asset)} detail={`Transfer from ${t.currentHolder.name} to ${t.newHolder.name}`}><Button size="sm" to="/allocations/transfers">Review</Button></Row>)}
                {repairs.map((r) => <Row key={r.id} title={assetLink(r.asset)} detail={r.isTechnician ? 'They are the technician for this repair' : 'They reported this problem'}><Button size="sm" to="/maintenance">Open board</Button></Row>)}
              </ul>
            )}
          </Card>
        </div>
      )}
      {dialog?.type === 'return' && <ReturnModal asset={{ ...dialog.item.asset, allocations: [{ id: dialog.item.allocationId }] }} onClose={close} />}
      <ConfirmationDialog isOpen={dialog?.type === 'undo'} onClose={close} onConfirm={() => undo.mutate()} isLoading={undo.isPending} title="Remove this offboarding?" message="Use this if it was started by mistake. Returns and cancelled bookings are not undone." confirmText="Remove" />
      <ConfirmationDialog isOpen={dialog?.type === 'deactivate'} onClose={close} onConfirm={() => deactivate.mutate()} isLoading={deactivate.isPending} title={`Deactivate ${employee.name}?`} message="They are logged out and cannot log in again until you reactivate the account." confirmText="Deactivate" />
    </div>
  );
};

export const Offboard = () => {
  const [params, setParams] = useSearchParams();
  const [starting, setStarting] = useState(params.has('person'));
  const open = (id) => setParams({ tab: 'offboard', ...(id ? { case: id } : {}) });
  const { data, isPending } = useQuery({ queryKey: ['offboarding'], queryFn: async () => (await api.get('/api/offboarding')).data.data });
  if (params.get('case')) return <Checklist key={params.get('case')} id={params.get('case')} onBack={() => open(null)} />;

  const columns = [
    { key: 'name', label: 'Person', title: true, render: (c) => <div><button type="button" onClick={() => open(c.id)} className="font-medium underline-offset-2 hover:underline">{c.employee.name}</button><span className="block text-xs text-muted">{c.employee.department?.name ?? 'No department'}</span></div> },
    { key: 'lastDay', label: 'Last day', render: (c) => formatDate(c.lastDay) ?? 'Not set' },
    { key: 'assets', label: 'Assets settled', render: (c) => `${c.settled} of ${c.total}` },
    { key: 'status', label: 'Status', render: (c) => <Badge tone={c.completedAt ? 'success' : 'warning'}>{c.completedAt ? `Finished ${formatDate(c.completedAt)}` : 'In progress'}</Badge> },
    { key: 'actions', label: '', className: 'md:text-right', render: (c) => <Button size="sm" aria-label={`Open offboarding for ${c.employee.name}`} onClick={() => open(c.id)}>Open</Button> },
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Collect everything a person holds before they leave.</p>
        <Button variant="primary" icon={UserMinus} onClick={() => setStarting(true)}>Offboard someone</Button>
      </div>
      <Table columns={columns} data={data} isLoading={isPending} empty={<EmptyState title="No one is leaving">Start here when someone hands in their notice.</EmptyState>} />
      {starting && <StartModal initial={params.get('person')} onClose={() => setStarting(false)} onStarted={(id) => open(id)} />}
    </div>
  );
};

export default Offboard;
