import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../services/api';
import { employeeLabel, fetchEmployees } from '../../services/lookups';
import { errorMessage, humanize } from '../../services/format';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { Button, Input, Modal, Select, Textarea } from '../ui';

/** A dialog with one form: submits, shows the result, refreshes the page's data and closes. */
export const ActionModal = ({ title, submitLabel, variant = 'primary', submit, success, failure, onClose, children }) => {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: submit,
    onSuccess: () => {
      addToast(success, 'success');
      queryClient.invalidateQueries();
      onClose();
    },
  });
  return (
    <Modal isOpen onClose={onClose} title={title}>
      <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }} className="space-y-4">
        {children}
        {mutation.error && <p role="alert" className="text-sm text-danger">{errorMessage(mutation.error, failure)}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={variant} loading={mutation.isPending}>{submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
};

export const AllocateModal = ({ asset, onClose }) => {
  const { user } = useAuth();
  const [form, setForm] = useState({ employeeId: '', expectedReturnDate: '', remarks: '' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const departmentId = user.role === 'DEPARTMENT_HEAD' ? user.departmentId : undefined;
  const { data: employees = [] } = useQuery({
    queryKey: ['lookup', 'employees', departmentId],
    queryFn: () => fetchEmployees(departmentId && { departmentId }),
  });
  return (
    <ActionModal
      title={`Allocate ${asset.assetTag}`}
      submitLabel="Allocate asset"
      success="Asset allocated"
      failure="The asset could not be allocated"
      onClose={onClose}
      submit={() => api.post('/api/allocations', {
        assetId: asset.id, employeeId: form.employeeId, conditionAtAllocation: asset.condition,
        expectedReturnDate: form.expectedReturnDate || null, remarks: form.remarks.trim() || null,
      })}
    >
      <Select label="Give to" required value={form.employeeId} onChange={set('employeeId')}>
        <option value="">Choose a person</option>
        {employees.map((e) => <option key={e.uuid} value={e.uuid}>{employeeLabel(e)}</option>)}
      </Select>
      <Input label="Due back" type="date" hint="Leave empty if there is no return date." value={form.expectedReturnDate} onChange={set('expectedReturnDate')} />
      <Textarea label="Notes" maxLength={1000} value={form.remarks} onChange={set('remarks')} />
    </ActionModal>
  );
};

// The server decides; this only avoids offering changes it would refuse.
const NEXT_STATUS = {
  AVAILABLE: ['RESERVED', 'UNDER_MAINTENANCE', 'LOST', 'RETIRED'],
  ALLOCATED: ['LOST'],
  RESERVED: ['AVAILABLE', 'UNDER_MAINTENANCE'],
  UNDER_MAINTENANCE: ['AVAILABLE', 'ALLOCATED', 'LOST', 'RETIRED'],
  LOST: ['AVAILABLE', 'RETIRED'],
  RETIRED: ['DISPOSED'],
  DISPOSED: [],
};

export const statusOptions = (asset) => {
  const held = Boolean(asset.allocations?.length);
  return NEXT_STATUS[asset.status].filter((s) => (held ? ['ALLOCATED', 'LOST'].includes(s) : s !== 'ALLOCATED'));
};

export const ChangeStatusModal = ({ asset, onClose }) => {
  const [toStatus, setToStatus] = useState('');
  const [reason, setReason] = useState('');
  return (
    <ActionModal
      title={`Change status of ${asset.assetTag}`}
      submitLabel="Change status"
      success="Status changed"
      failure="The status could not be changed"
      onClose={onClose}
      submit={() => api.patch(`/api/assets/${asset.id}/status`, { toStatus, reason: reason.trim() })}
    >
      <Select label="New status" required hint={`Now ${humanize(asset.status).toLowerCase()}.`} value={toStatus} onChange={(e) => setToStatus(e.target.value)}>
        <option value="">Choose a status</option>
        {statusOptions(asset).map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
      </Select>
      <Textarea label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
    </ActionModal>
  );
};

export const ReportProblemModal = ({ asset, onClose }) => {
  const [priority, setPriority] = useState('MEDIUM');
  const [description, setDescription] = useState('');
  return (
    <ActionModal
      title={`Report a problem with ${asset.assetTag}`}
      submitLabel="Send report"
      success="Problem reported. An asset manager will review it."
      failure="The report could not be sent"
      onClose={onClose}
      submit={() => api.post('/api/maintenance', { assetId: asset.id, priority, description: description.trim() })}
    >
      <Textarea label="What is wrong?" required minLength={5} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
      <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
        <option value="LOW">Low, it still works</option>
        <option value="MEDIUM">Medium, it gets in the way</option>
        <option value="HIGH">High, it cannot be used</option>
        <option value="CRITICAL">Critical, it is a safety risk</option>
      </Select>
    </ActionModal>
  );
};

/** Managers take the asset back at once. Its holder asks, and a manager confirms. */
export const ReturnModal = ({ asset, asRequest, onClose }) => {
  const [condition, setCondition] = useState('GOOD');
  const [notes, setNotes] = useState('');
  const allocationId = asset.allocations[0].id;
  const needsRepair = condition === 'DAMAGED' || condition === 'NEEDS_REPAIR';
  const body = { condition, notes: notes.trim() || null };
  return (
    <ActionModal
      title={`${asRequest ? 'Request return of' : 'Return'} ${asset.assetTag}`}
      submitLabel={asRequest ? 'Request return' : 'Return asset'}
      success={asRequest ? 'Return requested' : needsRepair ? 'Asset returned and sent for repair' : 'Asset returned to inventory'}
      failure="The return did not go through"
      onClose={onClose}
      submit={() => (asRequest
        ? api.post('/api/allocations/returns', { allocationId, ...body })
        : api.post(`/api/allocations/${allocationId}/return`, body))}
    >
      <Select label="Condition" hint={needsRepair ? 'A repair ticket will be opened when it is returned.' : undefined} value={condition} onChange={(e) => setCondition(e.target.value)}>
        <option value="EXCELLENT">Excellent</option>
        <option value="GOOD">Good</option>
        <option value="DAMAGED">Damaged</option>
        <option value="NEEDS_REPAIR">Needs repair</option>
      </Select>
      <Textarea label="Notes" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
    </ActionModal>
  );
};
