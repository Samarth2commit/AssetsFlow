import React, { useRef } from 'react';

/** `items` is [{ id, label, count }]. Arrow keys move between tabs. The panel belongs to the caller. */
export const Tabs = ({ label, items, value, onChange }) => {
  const ref = useRef(null);
  const onKeyDown = (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const index = (items.findIndex((i) => i.id === value) + step + items.length) % items.length;
    onChange(items[index].id);
    ref.current.children[index].focus();
  };
  return (
    <div ref={ref} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto border-b border-line px-2">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={item.id === value}
          tabIndex={item.id === value ? 0 : -1}
          onClick={() => onChange(item.id)}
          className={`-mb-px h-11 whitespace-nowrap border-b-2 px-3 text-sm font-medium outline-offset-[-3px] transition-colors ${
            item.id === value ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-fg'
          }`}
        >
          {item.label}
          {item.count !== undefined && <span className="ml-1.5 text-xs font-normal tabular-nums">{item.count}</span>}
        </button>
      ))}
    </div>
  );
};

export default Tabs;
