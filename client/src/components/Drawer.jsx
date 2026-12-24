import React, { useId } from 'react';
import { X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import Button from './ui/Button';

/** Slides in from the right. Stays mounted when closed, so forms inside keep their state. */
export const Drawer = ({ isOpen, onClose, title, children, wide = false }) => {
  const panelRef = useDialog(isOpen, onClose);
  const titleId = useId();

  return (
    <div className={`fixed inset-0 z-50 overflow-hidden ${isOpen ? 'visible' : 'invisible transition-[visibility] duration-200'}`}>
      <div onClick={onClose} className={`fixed inset-0 bg-black/50 transition-opacity duration-200 ${isOpen ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`fixed inset-y-0 right-0 flex w-full ${wide ? 'max-w-3xl' : 'max-w-md'} flex-col border-l border-line bg-surface shadow-overlay outline-none transition-transform duration-200 ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex h-shell shrink-0 items-center justify-between border-b border-line pl-5 pr-2">
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" icon={X} onClick={onClose} aria-label="Close" />
        </div>
        <div className="relative flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

export default Drawer;
