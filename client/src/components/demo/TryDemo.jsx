import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { LoaderCircle, UserCog, UserRound } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSlow } from '../../hooks/useSlow';
import { demoService } from '../../services/demo.service';
import { errorMessage } from '../../services/format';
import { Button } from '../ui';
import { WAKING } from '../FullPageLoading';

const CHOICES = [['EMPLOYEE', 'Employee', UserRound], ['ASSET_MANAGER', 'Asset Manager', UserCog]];

/** On the login page. The server says whether the demo is open, so nothing shows when it is not. */
export const TryDemo = () => {
  const { startDemo } = useAuth();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(null);
  const [error, setError] = useState('');
  const { data: isOpen, isPending } = useQuery({ queryKey: ['demo-open'], queryFn: demoService.isOpen, retry: false });
  const isSlow = useSlow(isPending || Boolean(starting));

  const start = async (view) => {
    setError('');
    setStarting(view);
    try {
      await startDemo(view);
      navigate('/dashboard');
    } catch (err) {
      setError(errorMessage(err, 'The demo could not start. Please try again in a minute.'));
      setStarting(null);
    }
  };

  const waking = isSlow && (
    <p role="status" className="flex items-center gap-2 text-sm text-muted">
      <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />{WAKING}
    </p>
  );
  if (!isOpen) return waking ? <div className="mb-5">{waking}</div> : null;

  return (
    <section aria-labelledby="try-demo" className="mb-5 space-y-3">
      <div>
        <h2 id="try-demo" className="text-base font-semibold">Try the demo</h2>
        <p className="mt-0.5 text-sm text-muted">No account needed. Everything in it is sample data. Look around as:</p>
      </div>
      <div className="grid gap-2 min-[360px]:grid-cols-2">
        {CHOICES.map(([view, label, icon]) => (
          <Button key={view} variant="primary" icon={icon} loading={starting === view} disabled={Boolean(starting)} onClick={() => start(view)} aria-label={`Try the demo as ${label}`} className="!px-3">{label}</Button>
        ))}
      </div>
      {waking}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <p className="flex items-center gap-3 pt-2 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or log in to your account</p>
    </section>
  );
};

export default TryDemo;
