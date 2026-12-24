import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { setAccessToken } from '../services/api';
import { errorMessage } from '../services/format';
import { useToast } from '../contexts/ToastContext';
import AuthLayout from '../layouts/AuthLayout';
import { PasswordRules, meetsRules } from '../components/PasswordRules';
import { Button, PasswordInput } from '../components/ui';

export const ResetPassword = () => {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState(token ? '' : 'This link is incomplete. Ask for a new one.');
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!meetsRules(password)) { setError('The password does not meet all the rules yet.'); return; }
    if (password !== again) { setError('The two passwords do not match.'); return; }
    setError('');
    setIsSaving(true);
    try {
      await api.post('/api/auth/reset-password', { token, password });
      // Any session open in this browser has ended too
      setAccessToken('');
      window.dispatchEvent(new Event('auth-logout'));
      addToast('Password changed. Log in with your new password.', 'success');
      navigate('/login', { replace: true });
    } catch (e) {
      setError(errorMessage(e, 'That did not go through. Try again.'));
      setIsSaving(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      description="You will be logged out everywhere else."
      error={error}
      footer={<Link to="/forgot-password" className="font-medium text-primary underline underline-offset-2">Ask for a new link</Link>}
    >
      <form onSubmit={submit} className="space-y-4">
        <PasswordInput label="New password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <PasswordRules password={password} />
        <PasswordInput label="Confirm new password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
        <Button type="submit" variant="primary" loading={isSaving} disabled={!token} className="w-full">Change password</Button>
      </form>
    </AuthLayout>
  );
};

export default ResetPassword;
