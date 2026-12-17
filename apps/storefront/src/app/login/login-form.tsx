'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/form';
import { Modal } from '@/components/ui/interactive';
import { ApiError, errorMessage } from '@/lib/api/http';
import { useShop } from '@/lib/store';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm({ supportEmail }: { supportEmail: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get('next');
  const next = raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/account';
  const login = useShop((state) => state.login);
  const user = useShop((state) => state.user);
  const hydrated = useShop((state) => state.hydrated);
  const toast = useShop((state) => state.toast);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  // Already signed in: go straight to the destination.
  useEffect(() => {
    if (hydrated && user && !loading) router.replace(next);
  }, [hydrated, user, loading, next, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problems: Record<string, string> = {};
    if (!EMAIL.test(email.trim())) problems.email = 'Enter a valid email address.';
    if (!password) problems.password = 'Enter your password.';
    setErrors(problems);
    setFormError('');
    if (Object.keys(problems).length) return;
    setLoading(true);
    try {
      await login(email.trim().toLowerCase(), password);
      toast({ title: 'Welcome back', description: 'You are signed in.' });
      router.push(next);
    } catch (error) {
      setFormError(
        error instanceof ApiError && error.status === 401
          ? 'That email and password don’t match an account.'
          : errorMessage(error),
      );
      setLoading(false);
    }
  }

  return (
    <div>
      <p className="text-forest text-sm font-medium">My account</p>
      <h1 className="font-display text-display-md mt-3">Sign in</h1>
      <p className="text-muted mt-3 text-sm">
        New to BrightX?{' '}
        <Link
          href={`/register${next !== '/account' ? `?next=${encodeURIComponent(next)}` : ''}`}
          className="text-forest underline underline-offset-4"
        >
          Create an account
        </Link>
      </p>

      <form onSubmit={(event) => void submit(event)} noValidate className="mt-10 space-y-5">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setForgotOpen(true)}
            className="text-muted hover:text-forest text-xs underline underline-offset-4"
          >
            Forgot password?
          </button>
        </div>
        {formError && (
          <p className="bg-danger-soft text-danger rounded-xl px-4 py-3 text-sm" role="alert">
            {formError}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Sign in
        </Button>
      </form>

      <Modal open={forgotOpen} onClose={() => setForgotOpen(false)} title="Forgot your password?">
        <div className="space-y-5">
          <p className="text-muted text-sm leading-6">
            Write to us from the email on your account and our customer care team will help you
            reset it.
          </p>
          <a
            href={`mailto:${supportEmail}?subject=${encodeURIComponent('Password reset')}`}
            className="text-forest block text-sm font-medium underline underline-offset-4"
          >
            {supportEmail}
          </a>
          <Button className="w-full" variant="secondary" onClick={() => setForgotOpen(false)}>
            Back to sign in
          </Button>
        </div>
      </Modal>
    </div>
  );
}
