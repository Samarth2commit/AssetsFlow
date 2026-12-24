import React from 'react';
import { CircleAlert } from 'lucide-react';
import { Card } from '../components/ui';
import { Logo, ThemeButton } from '../components/shell/Brand';

/** The signed-out screens: one card on the page, with the brand frame above it. */
export const AuthLayout = ({ title, description, error, children, footer }) => (
  <div className="flex min-h-screen flex-col bg-canvas">
    <header className="flex h-14 items-center justify-between bg-frame px-4 sm:px-6">
      <Logo />
      <ThemeButton variant="frame" />
    </header>
    <main className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        <Card className="mt-6">
          {error && (
            <p role="alert" className="mb-4 flex items-start gap-2 rounded-control border border-danger-line bg-danger-soft p-3 text-sm text-danger">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{error}
            </p>
          )}
          {children}
        </Card>
        {footer && <p className="mt-4 text-center text-sm text-muted">{footer}</p>}
      </div>
    </main>
  </div>
);

export default AuthLayout;
