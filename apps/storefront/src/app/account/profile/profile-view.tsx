'use client';

import { useEffect, useState } from 'react';
import { AccountHeading } from '@/components/account/account-shell';
import { Button } from '@/components/ui/button';
import { SelectField, TextField, Toggle } from '@/components/ui/form';
import { Card, Skeleton } from '@/components/ui/primitives';
import { errorMessage } from '@/lib/api/http';
import { api, useShop } from '@/lib/store';
import { formatDate } from '@/lib/utils';

type Gender = 'FEMALE' | 'MALE' | 'NON_BINARY' | 'UNSPECIFIED';

interface ApiProfile {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  gender: Gender | null;
  birthday: string | null;
  newsletterOptIn: boolean;
  smsOptIn: boolean;
  whatsappOptIn: boolean;
  createdAt: string;
}

const GENDERS = [
  { value: 'UNSPECIFIED', label: 'Prefer not to say' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'MALE', label: 'Male' },
  { value: 'NON_BINARY', label: 'Non-binary' },
];

export function ProfileView() {
  const toast = useShop((state) => state.toast);
  const [profile, setProfile] = useState<ApiProfile | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', birthday: '', gender: 'UNSPECIFIED' as Gender });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [changing, setChanging] = useState(false);

  function apply(data: ApiProfile) {
    setProfile(data);
    setForm({
      name: data.name,
      phone: data.phone ?? '',
      birthday: data.birthday ? data.birthday.slice(0, 10) : '',
      gender: data.gender ?? 'UNSPECIFIED',
    });
  }

  useEffect(() => {
    api<ApiProfile>('/me/profile')
      .then(apply)
      .catch((error: unknown) => toast({ title: 'Could not load your profile', description: errorMessage(error), tone: 'error' }));
  }, [toast]);

  if (!profile) return <Skeleton className="h-[520px] rounded-[var(--radius-card)]" />;

  const dirty =
    form.name !== profile.name ||
    form.phone !== (profile.phone ?? '') ||
    form.birthday !== (profile.birthday?.slice(0, 10) ?? '') ||
    form.gender !== (profile.gender ?? 'UNSPECIFIED');

  async function patch(body: Record<string, unknown>, success: string) {
    try {
      apply(await api<ApiProfile>('/me/profile', { method: 'PATCH', body }));
      toast({ title: success, tone: 'success' });
      return true;
    } catch (error) {
      toast({ title: 'Could not save', description: errorMessage(error), tone: 'error' });
      return false;
    }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next.name = 'Enter your name.';
    if (form.phone && !/^(\+91[\s-]?)?[6-9]\d{4}\s?\d{5}$/.test(form.phone.trim())) next.phone = 'Enter a valid mobile number.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    await patch(
      {
        name: form.name.trim(),
        phone: form.phone ? form.phone.replace(/\s+/g, '') : undefined,
        gender: form.gender,
        birthday: form.birthday || undefined,
      },
      'Profile saved',
    );
    setSaving(false);
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!passwords.current) next.current = 'Enter your current password.';
    if (passwords.next.length < 8) next.next = 'Use at least 8 characters.';
    else if (passwords.next === passwords.current) next.next = 'Choose a new password.';
    if (passwords.confirm !== passwords.next) next.confirm = 'Passwords don’t match.';
    setPasswordErrors(next);
    if (Object.keys(next).length) return;
    setChanging(true);
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: passwords.current, newPassword: passwords.next },
      });
      setPasswords({ current: '', next: '', confirm: '' });
      toast({ title: 'Password updated', tone: 'success' });
    } catch (error) {
      setPasswordErrors({ current: errorMessage(error) });
    } finally {
      setChanging(false);
    }
  }

  return (
    <div className="space-y-8">
      <AccountHeading
        title="Profile"
        description={`Customer since ${formatDate(profile.createdAt, { month: 'long', year: 'numeric' })}`}
      />

      <Card>
        <h2 className="font-display mb-6 text-2xl">Personal details</h2>
        <form onSubmit={(event) => void saveProfile(event)} noValidate className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Full name"
            autoComplete="name"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            error={errors.name}
          />
          <TextField label="Email" value={profile.email} disabled hint="Contact customer care to change your email." />
          <TextField
            label="Mobile number"
            type="tel"
            autoComplete="tel"
            optional
            value={form.phone}
            onChange={(event) => setForm({ ...form, phone: event.target.value })}
            error={errors.phone}
          />
          <TextField
            label="Birthday"
            type="date"
            optional
            value={form.birthday}
            onChange={(event) => setForm({ ...form, birthday: event.target.value })}
          />
          <SelectField
            label="Gender"
            options={GENDERS}
            value={form.gender}
            onChange={(event) => setForm({ ...form, gender: event.target.value as Gender })}
          />
          <div className="flex items-end justify-end sm:col-span-2">
            <Button type="submit" disabled={!dirty} loading={saving}>
              Save changes
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="font-display mb-2 text-2xl">Communication preferences</h2>
        <div className="divide-line divide-y">
          <Toggle
            label="Email newsletter"
            description="New launches and offers."
            checked={profile.newsletterOptIn}
            onChange={(value) => void patch({ newsletterOptIn: value }, 'Preferences saved')}
          />
          <Toggle
            label="SMS updates"
            description="Offers by text message. Order updates are always sent."
            checked={profile.smsOptIn}
            onChange={(value) => void patch({ smsOptIn: value }, 'Preferences saved')}
          />
          <Toggle
            label="WhatsApp updates"
            description="Offers on WhatsApp."
            checked={profile.whatsappOptIn}
            onChange={(value) => void patch({ whatsappOptIn: value }, 'Preferences saved')}
          />
        </div>
      </Card>

      <Card>
        <h2 className="font-display mb-6 text-2xl">Change password</h2>
        <form onSubmit={(event) => void changePassword(event)} noValidate className="grid gap-5 sm:grid-cols-3">
          <TextField
            label="Current password"
            type="password"
            autoComplete="current-password"
            value={passwords.current}
            onChange={(event) => setPasswords({ ...passwords, current: event.target.value })}
            error={passwordErrors.current}
          />
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            value={passwords.next}
            onChange={(event) => setPasswords({ ...passwords, next: event.target.value })}
            error={passwordErrors.next}
          />
          <TextField
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            value={passwords.confirm}
            onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })}
            error={passwordErrors.confirm}
          />
          <div className="flex justify-end sm:col-span-3">
            <Button type="submit" variant="secondary" loading={changing}>
              Update password
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
