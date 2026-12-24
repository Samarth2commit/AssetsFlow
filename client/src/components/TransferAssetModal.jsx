import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';
import { errorMessage } from '../services/format';
import { employeeLabel, fetchEmployees } from '../services/lookups';
import Modal from './Modal';
import Button from './ui/Button';
import { Select, Textarea } from './ui/Field';

/** Ask for a held asset to move to someone else. `allocation` needs id and employeeId. */
export const TransferAssetModal = ({ assetName, holderName, allocation, initialEmployeeId = '', onClose }) => {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [employeeId, setEmployeeId] = useState(initialEmployeeId);
  const [reason, setReason] = useState('');
  const { data: employees = [] } = useQuery({ queryKey: ['lookup', 'employees', undefined], queryFn: () => fetchEmployees() });

  const mutation = useMutation({
    mutationFn: () => api.post('/api/allocations/transfers', { allocationId: allocation.id, requestedToId: employeeId, reason: reason.trim() }),
    onSuccess: () => {
      addToast('Transfer requested. It takes effect once approved.', 'success');
      queryClient.invalidateQueries();
      onClose();
    },
  });

  return (
    <Modal isOpen onClose={onClose} title="Request a transfer">
      <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }} className="space-y-4">
        <p className="text-sm text-muted">{assetName} is currently held by {holderName}.</p>
        <Select label="New holder" required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
          <option value="">Choose a person</option>
          {employees.filter((e) => e.uuid !== allocation.employeeId).map((e) => <option key={e.uuid} value={e.uuid}>{employeeLabel(e)}</option>)}
        </Select>
        <Textarea label="Reason" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        {mutation.error && <p role="alert" className="text-sm text-danger">{errorMessage(mutation.error, 'The transfer could not be requested')}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={mutation.isPending}>Request transfer</Button>
        </div>
      </form>
    </Modal>
  );
};

export default TransferAssetModal;
