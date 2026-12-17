'use client';

import { useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SelectField, TextArea, TextField } from '@/components/ui/form';
import { errorMessage } from '@/lib/api/http';
import { api, useShop } from '@/lib/store';

const TOPICS = [
  { value: 'order', label: 'Order or delivery' },
  { value: 'returns', label: 'Returns & refunds' },
  { value: 'product', label: 'Product question' },
  { value: 'partnership', label: 'Bulk orders & partnerships' },
  { value: 'other', label: 'Something else' },
];

export function ContactForm() {
  const user = useShop((state) => state.user);
  const [form, setForm] = useState<{
    name: string | null;
    email: string | null;
    topic: string;
    order: string;
    message: string;
  }>({ name: null, email: null, topic: '', order: '', message: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const name = form.name ?? user?.name ?? '';
  const email = form.email ?? user?.email ?? '';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problems: Record<string, string> = {};
    if (name.trim().length < 2) problems.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      problems.email = 'Enter a valid email address.';
    if (!form.topic) problems.topic = 'Choose a topic.';
    if (form.order && !/^#?[A-Z]{2,5}-\d{4,10}$/i.test(form.order.trim()))
      problems.order = 'Order numbers look like BX-100001.';
    if (form.message.trim().length < 10)
      problems.message = 'Tell us a little more (at least 10 characters).';
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setLoading(true);
    setFormError('');
    try {
      const result = await api<{ reference: string }>('/contact', {
        method: 'POST',
        body: {
          name: name.trim(),
          email: email.trim(),
          topic: form.topic,
          orderNumber: form.order.trim().replace(/^#/, '') || undefined,
          message: form.message.trim(),
          website: honeypot || undefined,
        },
      });
      setTicket(result.reference);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  if (ticket) {
    return (
      <div className="animate-fade-up bg-paper ring-line rounded-[var(--radius-card)] p-10 text-center ring-1" role="status">
        <CircleCheck className="text-success mx-auto size-10" strokeWidth={1.25} />
        <p className="font-display mt-6 text-3xl">Thank you, {name.split(' ')[0]}</p>
        <p className="text-muted mx-auto mt-3 max-w-md text-sm">
          Your reference is <span className="text-ink font-mono">{ticket}</span>. We’ll reply to {email}
          as soon as we can.
        </p>
        <Button
          variant="secondary"
          className="mt-8"
          onClick={() => {
            setTicket(null);
            setForm({ name: null, email: null, topic: '', order: '', message: '' });
          }}
        >
          Send another message
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-5 sm:grid-cols-2">
      <TextField
        label="Full name"
        value={name}
        onChange={(event) => setForm({ ...form, name: event.target.value })}
        error={errors.name}
        autoComplete="name"
      />
      <TextField
        label="Email"
        type="email"
        value={email}
        onChange={(event) => setForm({ ...form, email: event.target.value })}
        error={errors.email}
        autoComplete="email"
      />
      <SelectField
        label="Topic"
        value={form.topic}
        onChange={(event) => setForm({ ...form, topic: event.target.value })}
        error={errors.topic}
        placeholder="Select a topic"
        options={TOPICS}
      />
      <TextField
        label="Order number"
        optional
        placeholder="BX-100001"
        value={form.order}
        onChange={(event) => setForm({ ...form, order: event.target.value })}
        error={errors.order}
      />
      <div className="sm:col-span-2">
        <TextArea
          label="Message"
          rows={6}
          value={form.message}
          onChange={(event) => setForm({ ...form, message: event.target.value })}
          error={errors.message}
          hint={`${form.message.length}/1000`}
          maxLength={1000}
        />
      </div>
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
        value={honeypot}
        onChange={(event) => setHoneypot(event.target.value)}
      />
      {formError && (
        <p className="bg-danger-soft text-danger rounded-xl px-4 py-3 text-sm sm:col-span-2" role="alert">
          {formError}
        </p>
      )}
      <div className="flex items-center justify-between gap-4 sm:col-span-2">
        <p className="text-muted text-xs">We’ll only use your details to answer this message.</p>
        <Button type="submit" loading={loading}>
          Send message
        </Button>
      </div>
    </form>
  );
}
