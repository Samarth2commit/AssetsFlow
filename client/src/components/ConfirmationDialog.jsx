import React from 'react';
import Modal from './Modal';
import Button from './ui/Button';

export const ConfirmationDialog = ({
  isOpen, onClose, onConfirm, title = 'Are you sure?', message = 'This action cannot be undone.', confirmText = 'Confirm', cancelText = 'Cancel', isLoading = false,
}) => (
  <Modal
    isOpen={isOpen}
    onClose={onClose}
    title={title}
    footer={(
      <>
        <Button onClick={onClose} disabled={isLoading}>{cancelText}</Button>
        <Button variant="danger" onClick={onConfirm} loading={isLoading}>{confirmText}</Button>
      </>
    )}
  >
    <p className="text-sm text-muted">{message}</p>
  </Modal>
);

export default ConfirmationDialog;
