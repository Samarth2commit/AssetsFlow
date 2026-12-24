import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { errorMessage } from '../services/format';
import AuthLayout from '../layouts/AuthLayout';
import { Button, Input } from '../components/ui';

export const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setIsSending(true);
    try {
      await api.post('/api/auth/forgot-password', { email });
      setSentTo(email);
    } catch (e) {
      setError(errorMessage(e, 'That did not go through. Try again.'));
    } finally {
      setIsSending(false);
    }
  };
  return (
    <AuthLayout
      title={sentTo ? 'Check for your link' : 'Forgot your password?'}
      description={sentTo ? undefined : 'Enter your email to get a link for choosing a new one.'}
      error={error}
      footer={<Link to="/login" className="font-medium text-primary underline underline-offset-2">Back to log in</Link>}
    >
      {sentTo ? (
        <div className="space-y-3 text-sm" role="status">
          <p>If <strong className="break-words font-semibold">{sentTo}</strong> has an account, a reset link is on its way. It works once, for 30 minutes.</p>
          {import.meta.env.DEV && <p className="rounded-control bg-sunken p-3 text-muted">Development: email is not set up, so the link is printed in the server console.</p>}
          <Button onClick={() => setSentTo('')} className="w-full">Use another email</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Input label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" variant="primary" loading={isSending} className="w-full">Send the link</Button>
        </form>
      )}
    </AuthLayout>
  );
};

export default ForgotPassword;
