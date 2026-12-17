'use client';

import { LogIn } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Logo } from '@/components/shell/sidebar';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/controls';
import { Card } from '@/components/ui/display';
import { ApiError, errorMessage, staffLogin } from '@/lib/api/client';

/** Staff sign-in against the BrightX API (team accounts are managed under Users & roles). */
export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return setError('Enter your work email address.');
    if (!password) return setError('Enter your password.');
    setLoading(true);
    try {
      await staffLogin(email.trim(), password);
      const next = params.get('next');
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
    } catch (err) {
      setLoading(false);
      setError(
        err instanceof ApiError && err.status === 401
          ? 'That email and password don’t match a team account.'
          : errorMessage(err),
      );
    }
  };

  return (
    <Card className="w-full max-w-sm p-7">
      <Logo />
      <h1 className="text-fg mt-6 text-xl font-semibold tracking-tight">Sign in to the admin</h1>
      <p className="text-fg-2 mt-1 text-sm">Use your BrightX team account.</p>
      <form
        noValidate
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field label="Work email">
          {(id) => (
            <Input
              id={id}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
            />
          )}
        </Field>
        <Field label="Password" hint="Forgotten it? Ask an administrator to reset it from Users & roles.">
          {(id) => (
            <Input
              id={id}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        {error && (
          <p role="alert" className="bg-danger-soft text-danger rounded-lg px-3 py-2 text-[13px]">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" className="w-full" loading={loading} icon={<LogIn />}>
          Sign in
        </Button>
      </form>
    </Card>
  );
}
