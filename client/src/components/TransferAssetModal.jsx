import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';
import { employeeLabel, fetchEmployees } from '../services/lookups';
import Modal from './Modal';

/** Ask for a held asset to move to someone else. `allocation` needs id and employeeId. */
export const TransferAssetModal = ({ assetName, holderName, allocation, initialEmployeeId = '', onClose }) => {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [employeeId, setEmployeeId] = useState(initialEmployeeId);
  const [reason, setReason] = useState('');
  const { data: employees = [] } = useQuery({ queryKey: ['lookup', 'employees'], queryFn: () => fetchEmployees() });

  const mutation = useMutation({
    mutationFn: () => api.post('/api/allocations/transfers', { allocationId: allocation.id, requestedToId: employeeId, reason: reason.trim() }),
    onSuccess: () => {
      addToast('Transfer requested. It takes effect once approved.', 'success');
      queryClient.invalidateQueries();
      onClose();
    },
    onError: (err) => addToast(err.response?.data?.message || 'Failed to request transfer', 'error'),
  });

  return (
    <Modal isOpen onClose={onClose} title="Request a transfer">
      <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }} className="space-y-4 text-sm">
        <p className="text-odoo-textSecondary">
          <strong className="text-odoo-textPrimary">{assetName}</strong> is currently held by <strong className="text-odoo-textPrimary">{holderName}</strong>.
        </p>
        <label className="block space-y-1.5">
          <span className="font-semibold">New holder</span>
          <select required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="w-full px-3 py-2 bg-white border border-odoo-border rounded-lg focus-ring">
            <option value="">Choose a person</option>
            {employees.filter((e) => e.uuid !== allocation.employeeId).map((e) => (
              <option key={e.uuid} value={e.uuid}>{employeeLabel(e)}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5">
          <span className="font-semibold">Reason</span>
          <textarea required rows="3" value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 border border-odoo-border rounded-lg focus-ring" />
        </label>
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 py-2 border border-odoo-border rounded-lg font-bold">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="flex-1 py-2 bg-primary hover:bg-primary-hover text-white rounded-lg font-bold disabled:opacity-50">Request transfer</button>
        </div>
      </form>
    </Modal>
  );
};

export default TransferAssetModal;
