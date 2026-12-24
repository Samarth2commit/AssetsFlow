import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDismiss } from '../../hooks/useDismiss';
import Button from './Button';

const itemClass = (item) =>
  `flex h-10 w-full items-center gap-3 rounded px-3 text-left text-sm hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent ${item.danger ? 'text-danger' : ''}`;

/**
 * A button that opens a short list. `items` is [{ label, icon, onSelect or to, danger, disabled, hint }].
 * It is placed with fixed coordinates, so scrolling tables do not cut it off.
 */
export const Menu = ({ items, ...button }) => {
  const [place, setPlace] = useState(null);
  const close = () => setPlace(null);
  const ref = useDismiss(Boolean(place), close);
  const listRef = useRef(null);

  const toggle = (event) => {
    if (place) return close();
    const box = event.currentTarget.getBoundingClientRect();
    const height = items.length * 40 + 10;
    const top = box.bottom + 4 + height > window.innerHeight ? Math.max(8, box.top - height - 4) : box.bottom + 4;
    return setPlace({ top, right: Math.max(8, window.innerWidth - box.right) });
  };

  useEffect(() => {
    if (!place) return undefined;
    listRef.current?.querySelector('a, button:not(:disabled)')?.focus({ preventScroll: true });
    window.addEventListener('scroll', close, true);
    return () => window.removeEventListener('scroll', close, true);
  }, [place]);

  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const options = [...listRef.current.querySelectorAll('a, button:not(:disabled)')];
    options[(options.indexOf(document.activeElement) + step + options.length) % options.length]?.focus();
  };

  return (
    <div ref={ref} className="inline-block">
      <Button {...button} onClick={toggle} aria-expanded={Boolean(place)} />
      {place && (
        <ul ref={listRef} onKeyDown={onKeyDown} style={place} className="fixed z-40 min-w-52 rounded-control border border-line bg-surface p-1 text-fg shadow-overlay">
          {items.map((item) => {
            const Icon = item.icon;
            const content = <>{Icon && <Icon className="h-4 w-4" aria-hidden="true" />}{item.label}</>;
            return (
              <li key={item.label}>
                {item.to
                  ? <Link to={item.to} onClick={close} className={itemClass(item)}>{content}</Link>
                  : <button type="button" disabled={item.disabled} title={item.hint} onClick={() => { close(); item.onSelect(); }} className={itemClass(item)}>{content}</button>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default Menu;
