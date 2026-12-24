import React from 'react';

/** A titled section. `flush` removes the padding, for lists that run edge to edge. */
export const Card = ({ title, count, action, flush = false, className = '', children, ...props }) => (
  <section className={`rounded-card border border-line bg-surface shadow-raised ${className}`} {...props}>
    {title && (
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-2">
        <h2 className="text-sm font-semibold">
          {title}
          {count !== undefined && <span className="ml-2 font-normal tabular-nums text-muted">{count}</span>}
        </h2>
        {action}
      </div>
    )}
    <div className={flush ? '' : 'p-4'}>{children}</div>
  </section>
);

export default Card;
