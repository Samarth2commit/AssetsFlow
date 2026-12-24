import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const openDialogs = [];

/**
 * Keyboard behaviour for anything modal: moves focus in, keeps Tab inside, closes on Escape
 * (topmost dialog only), locks page scroll and gives focus back. Put the ref on the panel.
 */
export const useDialog = (isOpen, onClose) => {
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return undefined;
    const id = {};
    const returnTo = document.activeElement;
    const focusable = () => [...(panelRef.current?.querySelectorAll(FOCUSABLE) ?? [])].filter((el) => el.offsetParent);
    openDialogs.push(id);
    document.body.style.overflow = 'hidden';

    // Prefer the first field over the close button
    const first = panelRef.current?.querySelector('[data-autofocus]') ?? focusable().find((el) => el.matches('input, select, textarea'));
    (first ?? panelRef.current)?.focus({ preventScroll: true });

    const onKeyDown = (event) => {
      if (openDialogs.at(-1) !== id) return;
      if (event.key === 'Escape') {
        closeRef.current();
      } else if (event.key === 'Tab') {
        const items = focusable();
        const edge = event.shiftKey ? items[0] : items.at(-1);
        const inside = panelRef.current?.contains(document.activeElement) && document.activeElement !== panelRef.current;
        if (items.length && (!inside || document.activeElement === edge)) {
          event.preventDefault();
          (event.shiftKey ? items.at(-1) : items[0]).focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      openDialogs.splice(openDialogs.indexOf(id), 1);
      if (!openDialogs.length) document.body.style.overflow = '';
      returnTo?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  return panelRef;
};
