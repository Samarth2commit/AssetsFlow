import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import AuthLayout from '../layouts/AuthLayout';
import TryDemo from '../components/demo/TryDemo';
import { Button, Input, PasswordInput } from '../components/ui';

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email is required')
    .email('Please enter a valid email address')
    .toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const Login = () => {
  const { login, hasDemoEnded } = useAuth();
  const navigate = useNavigate();
  const [apiError, setApiError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (data) => {
    setApiError('');
    setIsSubmitting(true);
    try {
      await login(data.email, data.password);
      navigate('/dashboard');
    } catch (error) {
      setApiError(error.response?.data?.message || 'Invalid email or password. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Log in"
      description="Track, book and look after your organisation's assets."
      error={apiError}
      footer={<>New here? <Link to="/signup" className="font-medium text-primary underline underline-offset-2">Create an account</Link></>}
    >
      {hasDemoEnded && <p role="status" className="mb-4 rounded-control border border-line bg-sunken p-3 text-sm">Your demo has ended. You can start a new one.</p>}
      <TryDemo />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <PasswordInput label="Password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        <p className="text-right text-sm"><Link to="/forgot-password" className="font-medium text-primary underline underline-offset-2">Forgot password?</Link></p>
        <Button type="submit" variant="primary" loading={isSubmitting} className="w-full">Log in</Button>
      </form>
    </AuthLayout>
  );
};

export default Login;
