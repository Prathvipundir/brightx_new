'use client';

import { PlugZap, Play, Save } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/controls';
import { Card, CardHeader } from '@/components/ui/display';
import { api, errorMessage } from '@/lib/api/client';
import { useAdmin } from '@/lib/store';
import type { Integration, IntegrationField } from '@/lib/types';
import { formatDate } from '@/lib/utils';

type Values = Record<string, string>;

const asText = (field: IntegrationField, value: unknown) =>
  value === undefined || value === null
    ? ''
    : field.type === 'json' && typeof value !== 'string'
      ? JSON.stringify(value, null, 2)
      : String(value);

/**
 * Settings for one integration, driven by the field list the API describes.
 * Secrets are never sent back to the browser: leave a secret empty to keep the saved one.
 */
export function IntegrationSettings({ row }: { row: Integration }) {
  const toast = useAdmin((state) => state.toast);
  const refresh = useAdmin((state) => state.refresh);
  const [enabled, setEnabled] = useState(row.enabled);
  const [mode, setMode] = useState(row.mode);
  const [config, setConfig] = useState<Values>(() =>
    Object.fromEntries(
      row.fields.filter((f) => !f.secret).map((f) => [f.key, asText(f, row.config[f.key])]),
    ),
  );
  const [secrets, setSecrets] = useState<Values>({});
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (label: string, task: () => Promise<string | void>) => {
    setBusy(label);
    try {
      const message = await task();
      await refresh(['integrations']);
      toast({ title: `${label}: done`, description: message || undefined });
    } catch (error) {
      toast({ title: `${label} failed`, description: errorMessage(error), tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const save = () =>
    run('Save', async () => {
      const parsed: Record<string, unknown> = {};
      for (const field of row.fields.filter((f) => !f.secret)) {
        const raw = config[field.key] ?? '';
        if (raw === '') continue;
        if (field.type === 'number') parsed[field.key] = Number(raw);
        else if (field.type === 'boolean') parsed[field.key] = raw === 'true';
        else if (field.type === 'json') {
          try {
            parsed[field.key] = JSON.parse(raw);
          } catch {
            throw new Error(`${field.label} isn’t valid JSON.`);
          }
        } else parsed[field.key] = raw;
      }
      const changedSecrets = Object.fromEntries(
        Object.entries(secrets).filter(([, value]) => value.trim() !== ''),
      );
      await api(`/integrations/${row.id}`, {
        method: 'PATCH',
        body: {
          enabled,
          mode: mode.toUpperCase(),
          config: parsed,
          ...(Object.keys(changedSecrets).length ? { secrets: changedSecrets } : {}),
        },
      });
      setSecrets({});
    });

  const test = () =>
    run('Connection test', async () => {
      const result = await api<{ ok?: boolean; message?: string }>(`/integrations/${row.id}/test`, {
        method: 'POST',
      });
      if (result?.ok === false) throw new Error(result.message || 'The provider rejected the settings.');
      return result?.message;
    });

  const operate = (key: string, label: string) =>
    run(label, async () => {
      const result = await api<{ message?: string }>(`/integrations/${row.id}/operations/${key}`, {
        method: 'POST',
        body: {},
      });
      return result?.message;
    });

  const input = (field: IntegrationField) => {
    if (field.secret) {
      const saved = row.secrets[field.key];
      return (
        <Field
          key={field.key}
          label={field.label}
          required={field.required && !saved}
          hint={saved ? `Saved (${saved}). Leave empty to keep it.` : field.help}
        >
          {(id) =>
            field.type === 'textarea' ? (
              <Textarea
                id={id}
                rows={4}
                value={secrets[field.key] ?? ''}
                onChange={(e) => setSecrets((s) => ({ ...s, [field.key]: e.target.value }))}
                autoComplete="off"
              />
            ) : (
              <Input
                id={id}
                type="password"
                autoComplete="new-password"
                value={secrets[field.key] ?? ''}
                onChange={(e) => setSecrets((s) => ({ ...s, [field.key]: e.target.value }))}
              />
            )
          }
        </Field>
      );
    }
    const value = config[field.key] ?? '';
    const set = (next: string) => setConfig((c) => ({ ...c, [field.key]: next }));
    if (field.type === 'boolean')
      return (
        <Switch
          key={field.key}
          checked={value === 'true'}
          onChange={(checked) => set(String(checked))}
          label={field.label}
          description={field.help}
        />
      );
    return (
      <Field key={field.key} label={field.label} required={field.required} hint={field.help}>
        {(id) =>
          field.type === 'select' && field.options ? (
            <Select id={id} value={value} onChange={(e) => set(e.target.value)} options={field.options} placeholder="" />
          ) : field.type === 'json' || field.type === 'textarea' ? (
            <Textarea id={id} rows={4} className="font-mono text-xs" value={value} onChange={(e) => set(e.target.value)} />
          ) : (
            <Input
              id={id}
              type={field.type === 'number' ? 'number' : field.type === 'email' ? 'email' : 'text'}
              placeholder={field.placeholder}
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          )
        }
      </Field>
    );
  };

  return (
    <div className="space-y-5 p-5">
      <p className="text-fg-2 text-sm">{row.description}</p>
      {row.credentialError && (
        <p className="bg-danger-soft text-danger rounded-lg px-3 py-2 text-[13px]">{row.credentialError}</p>
      )}
      <Card>
        <CardHeader title="Connection" description={row.sandboxNotes || undefined} />
        <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
          <Switch checked={enabled} onChange={setEnabled} label="Enabled" description="Turn on once the test passes." />
          <Field label="Mode">
            {(id) => (
              <Select
                id={id}
                value={mode}
                onChange={(e) => setMode(e.target.value as Integration['mode'])}
                options={[
                  { value: 'sandbox', label: 'Sandbox / test' },
                  { value: 'live', label: 'Live' },
                ]}
              />
            )}
          </Field>
          {row.fields.map(input)}
          {row.webhookUrl && (
            <Field label="Webhook URL" hint="Paste this into the provider’s dashboard.">
              {(id) => <Input id={id} readOnly value={row.webhookUrl} className="font-mono text-xs" />}
            </Field>
          )}
        </div>
        <div className="border-border flex flex-wrap gap-2 border-t px-5 py-4">
          <Button variant="primary" icon={<Save />} loading={busy === 'Save'} disabled={Boolean(busy)} onClick={() => void save()}>
            Save settings
          </Button>
          <Button icon={<PlugZap />} loading={busy === 'Connection test'} disabled={Boolean(busy)} onClick={() => void test()}>
            Test connection
          </Button>
          {row.docsUrl && (
            <a href={row.docsUrl} target="_blank" rel="noreferrer" className="text-accent-text self-center text-[13px] hover:underline">
              Provider documentation
            </a>
          )}
        </div>
      </Card>
      {row.operations.some((o) => o.manual) && (
        <Card>
          <CardHeader title="Operations" description="Run a sync now. Scheduled runs also happen automatically when enabled." />
          <ul className="divide-border divide-y px-5 pb-2">
            {row.operations
              .filter((o) => o.manual)
              .map((operation) => (
                <li key={operation.key} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-fg text-sm font-medium">{operation.label}</p>
                    <p className="text-fg-3 text-xs">{operation.description}</p>
                  </div>
                  <Button
                    size="sm"
                    icon={<Play />}
                    loading={busy === operation.label}
                    disabled={Boolean(busy) || !row.enabled}
                    onClick={() => void operate(operation.key, operation.label)}
                  >
                    Run
                  </Button>
                </li>
              ))}
          </ul>
        </Card>
      )}
      <p className="text-fg-3 text-xs">
        {row.lastTestedAt
          ? `Last tested ${formatDate(row.lastTestedAt, true)}${row.lastTestMessage ? `: ${row.lastTestMessage}` : ''}`
          : 'Never tested.'}
        {row.lastError ? ` Last error: ${row.lastError}` : ''}
      </p>
    </div>
  );
}
