import React, { useId } from 'react';
import { X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import Button from './ui/Button';

export const Modal = ({ isOpen, onClose, title, children, footer, wide = false }) => {
  const panelRef = useDialog(isOpen, onClose);
  const titleId = useId();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div onClick={onClose} className="fixed inset-0 bg-black/50" aria-hidden="true" />
      <div className="flex min-h-full items-end justify-center sm:items-center sm:p-4">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={`relative w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} rounded-t-card border border-line bg-surface shadow-overlay outline-none sm:rounded-card`}
        >
          <div className="flex items-center justify-between gap-3 border-b border-line py-2 pl-5 pr-2">
            <h2 id={titleId} className="text-base font-semibold">{title}</h2>
            <Button variant="ghost" size="icon" icon={X} onClick={onClose} aria-label="Close" />
          </div>
          <div className="max-h-[70vh] overflow-y-auto p-5">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </div>
      </div>
    </div>
  );
};

export default Modal;
