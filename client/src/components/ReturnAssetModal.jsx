import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';
import Modal from './Modal';

/** A manager takes an asset back in one step. Damaged returns go straight to a repair ticket. */
export const ReturnAssetModal = ({ asset, onClose }) => {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [condition, setCondition] = useState('GOOD');
  const [notes, setNotes] = useState('');
  const needsRepair = condition === 'DAMAGED' || condition === 'NEEDS_REPAIR';

  const mutation = useMutation({
    mutationFn: () => api.post(`/api/allocations/${asset.allocations[0].id}/return`, { condition, notes: notes.trim() || null }),
    onSuccess: () => {
      addToast(needsRepair ? 'Asset returned and sent for repair' : 'Asset returned to inventory', 'success');
      queryClient.invalidateQueries();
      onClose();
    },
    onError: (err) => addToast(err.response?.data?.message || 'Failed to return asset', 'error'),
  });

  return (
    <Modal isOpen onClose={onClose} title={`Return ${asset.assetTag}`}>
      <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }} className="space-y-4 text-sm">
        <p className="text-odoo-textSecondary">
          Take <strong className="text-odoo-textPrimary">{asset.name}</strong> back from {asset.allocatedTo?.name}.
        </p>
        <label className="block space-y-1.5">
          <span className="font-semibold">Condition</span>
          <select value={condition} onChange={(e) => setCondition(e.target.value)} className="w-full px-3 py-2 bg-white border border-odoo-border rounded-lg focus-ring">
            <option value="EXCELLENT">Excellent</option>
            <option value="GOOD">Good</option>
            <option value="DAMAGED">Damaged</option>
            <option value="NEEDS_REPAIR">Needs repair</option>
          </select>
        </label>
        {needsRepair && <p className="text-xs text-amber-800">A repair ticket will be opened and approved.</p>}
        <label className="block space-y-1.5">
          <span className="font-semibold">Notes</span>
          <textarea rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-odoo-border rounded-lg focus-ring" />
        </label>
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 py-2 border border-odoo-border rounded-lg font-bold">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="flex-1 py-2 bg-primary hover:bg-primary-hover text-white rounded-lg font-bold disabled:opacity-50">Return asset</button>
        </div>
      </form>
    </Modal>
  );
};

export default ReturnAssetModal;
