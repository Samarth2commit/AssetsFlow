import React, { useState } from 'react';
import { ArrowRight, Check, FlaskConical, ListChecks, LogOut, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { errorMessage } from '../../services/format';
import { Button } from '../ui';

const VIEWS = [['EMPLOYEE', 'Employee'], ['ASSET_MANAGER', 'Asset Manager']];

const STEPS = {
  EMPLOYEE: [
    { title: 'Search for a laptop', hint: 'See which are free and who has the others.', path: '/assets?search=laptop' },
    { title: 'Book a room', hint: 'Pick a time. No one else can take that slot.', path: '/resource-booking?new=1' },
    { title: 'Report a problem', hint: 'Your laptop is at the top of the list.', path: '/maintenance?new=1' },
  ],
  ASSET_MANAGER: [
    { title: 'Approve a request', hint: 'Requests wait on Home. Approve or decline one.', path: '/dashboard', scrollTo: 'queue' },
    { title: "Open an asset's history", hint: 'Choose any asset to see all that happened to it.', path: '/assets?status=ALLOCATED' },
    { title: 'Look at Reports', hint: 'See what is idle, costly or due for replacement.', path: '/reports' },
  ],
};

const Guide = ({ view, done, onStep, onClose }) => (
  <section aria-labelledby="demo-guide" className="border-t border-warning-line bg-surface px-4 py-3 text-fg lg:px-6">
    <div className="flex items-center justify-between gap-3">
      <h2 id="demo-guide" className="text-sm font-semibold">Try this</h2>
      <Button variant="ghost" size="icon" icon={X} onClick={onClose} aria-label="Close the guide" className="-my-2 -mr-2" />
    </div>
    <ol className="mt-1 grid gap-2 md:grid-cols-3">
      {STEPS[view].map((step, i) => {
        const isDone = done.includes(step.path);
        return (
          <li key={step.path}>
            <button type="button" onClick={() => onStep(step)} className="group flex h-full w-full items-center gap-3 rounded-control border border-line px-3 py-2 text-left hover:border-primary hover:bg-sunken">
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${isDone ? 'bg-success-soft text-success' : 'bg-primary text-white'}`}>
                {isDone ? <><Check className="h-4 w-4" aria-hidden="true" /><span className="sr-only">Opened:</span></> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{step.title}</span>
                <span className="block text-xs text-muted">{step.hint}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted group-hover:text-primary" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ol>
    <p className="mt-2 text-xs text-muted">Other visitors share this sample company, so anything you type is saved as sample text.</p>
  </section>
);

/** Above every page in the demo: what this is, whose view it is, what to try and the way out. */
export const DemoBar = ({ onOpenLink }) => {
  const { user, switchDemo, logout } = useAuth();
  const { addToast } = useToast();
  const [isOpen, setIsOpen] = useState(true);
  const [done, setDone] = useState([]);
  const [isSwitching, setIsSwitching] = useState(false);
  const { view } = user.demo;

  const choose = async (next) => {
    if (next === view || isSwitching) return;
    setIsSwitching(true);
    try {
      await switchDemo(next);
      onOpenLink('/dashboard'); // the page they were on may not exist in the other view
      setIsOpen(true);
    } catch (error) {
      addToast(errorMessage(error, 'The view could not be switched'), 'error');
    } finally {
      setIsSwitching(false);
    }
  };

  const openStep = (step) => {
    setDone((d) => [...d, step.path]);
    if (window.matchMedia('(max-width: 767px)').matches) setIsOpen(false); // on a phone it would cover the page
    onOpenLink(step.path);
    window.scrollTo(0, 0);
    if (step.scrollTo) setTimeout(() => document.getElementById(step.scrollTo)?.scrollIntoView({ block: 'start' }), 300); // once the page is drawn
  };

  return (
    <div className="border-b border-warning-line bg-warning-soft text-warning print:hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 lg:px-6">
        <p className="flex items-center gap-2 text-sm font-medium">
          <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />Demo: sample data, resets regularly
        </p>
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <div role="group" aria-label="View the demo as" className="flex rounded-control border border-warning-line bg-surface p-0.5">
            {VIEWS.map(([value, label]) => (
              <button
                key={value} type="button" aria-pressed={view === value} disabled={isSwitching} onClick={() => choose(value)}
                className={`h-8 rounded px-3 text-xs font-medium ${view === value ? 'bg-primary text-white' : 'text-fg hover:bg-sunken'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="flex h-9 items-center gap-1.5 rounded-control px-2 text-xs font-medium hover:underline">
            <ListChecks className="h-4 w-4" aria-hidden="true" />Try this
          </button>
          <button type="button" onClick={logout} aria-label="Leave the demo" className="ml-auto flex h-9 items-center gap-1.5 rounded-control px-2 text-xs font-medium hover:underline sm:ml-0">
            <LogOut className="h-4 w-4" aria-hidden="true" />Leave
          </button>
        </div>
      </div>
      {isOpen && <Guide view={view} done={done} onStep={openStep} onClose={() => setIsOpen(false)} />}
    </div>
  );
};

export default DemoBar;
