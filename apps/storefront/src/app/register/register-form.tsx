'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox, TextField } from '@/components/ui/form';
import { ApiError, errorMessage } from '@/lib/api/http';
import { useShop } from '@/lib/store';
import { cn } from '@/lib/utils';

function passwordChecks(password: string) {
  return [
    { label: '8+ characters', ok: password.length >= 8 },
    { label: 'A letter', ok: /[A-Za-z]/.test(password) },
    { label: 'A number', ok: /\d/.test(password) },
    { label: 'Upper & lower case', ok: /[a-z]/.test(password) && /[A-Z]/.test(password) },
  ];
}

export function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get('next');
  const next = raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/account';
  const referralCode = (params.get('ref') ?? '').toUpperCase();
  const register = useShop((state) => state.register);
  const toast = useShop((state) => state.toast);

  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [terms, setTerms] = useState(false);
  const [newsletter, setNewsletter] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);

  const checks = passwordChecks(form.password);
  const strength = checks.filter((check) => check.ok).length;
  const strengthLabel = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][strength];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problems: Record<string, string> = {};
    if (form.name.trim().length < 2) problems.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) problems.email = 'Enter a valid email address.';
    if (form.phone && !/^[6-9]\d{9}$/.test(form.phone)) problems.phone = 'Enter a valid 10-digit mobile number.';
    if (!checks[0]!.ok || !checks[1]!.ok || !checks[2]!.ok)
      problems.password = 'Use at least 8 characters with a letter and a number.';
    if (form.confirm !== form.password) problems.confirm = 'Passwords don’t match.';
    if (!terms) problems.terms = 'Please accept the terms to continue.';
    setErrors(problems);
    setFormError('');
    if (Object.keys(problems).length) return;

    setLoading(true);
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone ? `+91 ${form.phone}` : undefined,
        password: form.password,
        newsletterOptIn: newsletter,
        referralCode: /^[A-Z0-9]{4,16}$/.test(referralCode) ? referralCode : undefined,
      });
      toast({ title: `Welcome to BrightX, ${form.name.trim().split(' ')[0]}`, description: 'Your account is ready.' });
      router.push(next);
    } catch (error) {
      setFormError(
        error instanceof ApiError && error.status === 409
          ? 'An account with this email already exists. Try signing in.'
          : errorMessage(error),
      );
      setLoading(false);
    }
  }

  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: event.target.value });

  return (
    <div>
      <p className="text-forest text-sm font-medium">New to BrightX</p>
      <h1 className="font-display text-display-md mt-4">Create an account</h1>
      <p className="text-muted mt-3 text-sm">
        Already a member?{' '}
        <Link href="/login" className="text-forest underline underline-offset-4">
          Sign in
        </Link>
      </p>

      <form onSubmit={(event) => void submit(event)} noValidate className="mt-10 space-y-5">
        <TextField
          label="Full name"
          autoComplete="name"
          value={form.name}
          onChange={set('name')}
          error={errors.name}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={set('email')}
            error={errors.email}
          />
          <TextField
            label="Mobile number (optional)"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            autoComplete="tel-national"
            value={form.phone}
            onChange={(event) => setForm({ ...form, phone: event.target.value.replace(/\D/g, '') })}
            error={errors.phone}
          />
        </div>
        <div>
          <TextField
            label="Password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={set('password')}
            error={errors.password}
          />
          {form.password && (
            <div className="animate-fade-in mt-3">
              <div className="flex gap-1">
                {[0, 1, 2, 3].map((index) => (
                  <span
                    key={index}
                    className={cn(
                      'h-1 flex-1 transition-colors duration-300',
                      index < strength
                        ? strength <= 1
                          ? 'bg-danger'
                          : strength === 2
                            ? 'bg-warning'
                            : 'bg-success'
                        : 'bg-line',
                    )}
                  />
                ))}
              </div>
              <p className="text-muted mt-2 text-xs">
                Strength: <span className="text-ink">{strengthLabel}</span>
              </p>
              <ul className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
                {checks.map((check) => (
                  <li
                    key={check.label}
                    className={cn(
                      'flex items-center gap-1.5',
                      check.ok ? 'text-success' : 'text-muted',
                    )}
                  >
                    <Check className={cn('size-3', !check.ok && 'opacity-30')} /> {check.label}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <TextField
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          value={form.confirm}
          onChange={set('confirm')}
          error={errors.confirm}
        />
        <div className="space-y-3 pt-2">
          <Checkbox
            checked={newsletter}
            onChange={(event) => setNewsletter(event.target.checked)}
            label="Email me about new products and offers"
            description="Unsubscribe anytime."
          />
          <Checkbox
            checked={terms}
            onChange={(event) => setTerms(event.target.checked)}
            label={
              <>
                I agree to the{' '}
                <Link href="/terms" className="underline">
                  Terms
                </Link>{' '}
                and{' '}
                <Link href="/privacy" className="underline">
                  Privacy Policy
                </Link>
              </>
            }
          />
          {errors.terms && (
            <p className="text-danger text-xs" role="alert">
              {errors.terms}
            </p>
          )}
        </div>
        {formError && (
          <p className="bg-danger-soft text-danger rounded-xl px-4 py-3 text-sm" role="alert">
            {formError}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Create account
        </Button>
      </form>
    </div>
  );
}
