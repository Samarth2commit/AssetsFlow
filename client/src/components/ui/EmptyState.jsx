import React from 'react';

export const EmptyState = ({ title, children, action }) => (
  <div className="px-4 py-8 text-center">
    <p className="text-sm font-medium">{title}</p>
    {children && <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{children}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/** For a failed request, with a way to try again. */
export const ErrorState = ({ title = 'This could not be loaded', message, onRetry }) => (
  <div role="alert" className="px-4 py-8 text-center">
    <p className="text-sm font-medium text-danger">{title}</p>
    {message && <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{message}</p>}
    {onRetry && <button type="button" onClick={onRetry} className="mt-3 text-sm font-medium text-primary underline underline-offset-2">Try again</button>}
  </div>
);

export default EmptyState;
