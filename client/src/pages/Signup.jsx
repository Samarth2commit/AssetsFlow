import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { Check, Dot } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout';
import { Button, Input, PasswordInput } from '../components/ui';

const RULES = [['8 characters', /.{8,}/], ['A capital letter', /[A-Z]/], ['A small letter', /[a-z]/], ['A number', /[0-9]/]];

const signupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters long')
      .max(50, 'Name cannot exceed 50 characters'),
    email: z
      .string()
      .trim()
      .min(1, 'Email is required')
      .email('Please enter a valid email address')
      .toLowerCase(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long')
      .regex(/[A-Z]/, 'Password must contain at least one capital letter')
      .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
      .regex(/[0-9]/, 'Password must contain at least one number'),
    confirmPassword: z.string().min(1, 'Confirm password is required'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const Signup = () => {
  const { signup } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [apiError, setApiError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  });

  const password = watch('password', '');

  const onSubmit = async (data) => {
    setApiError('');
    setIsSubmitting(true);
    try {
      await signup(data.name, data.email, data.password);
      addToast('Account created. Log in to continue.', 'success');
      navigate('/login');
    } catch (error) {
      setApiError(error.response?.data?.message || 'Registration failed. Please check details and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create an account"
      description="You start as an employee. An administrator can change your role later."
      error={apiError}
      footer={<>Already have an account? <Link to="/login" className="font-medium text-primary underline underline-offset-2">Log in</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Input label="Full name" autoComplete="name" error={errors.name?.message} {...register('name')} />
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <PasswordInput label="Password" autoComplete="new-password" error={errors.password?.message} {...register('password')} />
        <ul aria-label="Password rules" className="grid grid-cols-2 gap-1 text-xs">
          {RULES.map(([label, test]) => {
            const met = test.test(password);
            const Icon = met ? Check : Dot;
            return <li key={label} className={`flex items-center gap-1 ${met ? 'text-success' : 'text-muted'}`}><Icon className="h-4 w-4" aria-hidden="true" />{label}<span className="sr-only">{met ? ', met' : ', not met'}</span></li>;
          })}
        </ul>
        <PasswordInput label="Confirm password" autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
        <Button type="submit" variant="primary" loading={isSubmitting} className="w-full">Create account</Button>
      </form>
    </AuthLayout>
  );
};

export default Signup;
