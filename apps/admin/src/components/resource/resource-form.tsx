'use client';

import { Lock, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardHeader, EmptyState } from '@/components/ui/display';
import { ConfirmDialog } from '@/components/ui/overlay';
import { getResource } from '@/lib/resources';
import { useActionCtx } from '@/lib/resources/ctx';
import type { AnyResource } from '@/lib/resources/types';
import { errorMessage } from '@/lib/api/client';
import { useAdmin, useEnsure, useLoaded } from '@/lib/store';
import { titleCase } from '@/lib/utils';
import { canEditRow } from './actions';
import { FormFields, validateFields, type Values } from './fields';
import { PageHeader } from './page-header';
import { NotFound } from './resource-detail';
import { FormSkeleton } from './skeletons';

type Row = { id: string } & Record<string, unknown>;

export function ResourceForm({ resourceKey, id }: { resourceKey: string; id?: string }) {
  const resource = getResource(resourceKey)!;
  useEnsure([resource.key]);
  const hydrated = useLoaded([resource.key]);
  const record = useAdmin((state) =>
    id ? (state.db[resource.key] as unknown as Row[]).find((r) => r.id === id) : undefined,
  );
  if (!hydrated) return <FormSkeleton />;
  if (id && !record) return <NotFound resource={resource} id={id} />;
  if (!resource.form || (!id && resource.canCreate === false)) {
    return (
      <Card>
        <EmptyState
          icon={<Lock className="size-5" />}
          title={`${titleCase(resource.plural)} can’t be ${id ? 'edited' : 'created'} here`}
          description="These records are created automatically by the system."
          action={<ButtonLink href={`/${resource.key}`}>Back</ButtonLink>}
          className="py-20"
        />
      </Card>
    );
  }
  if (record && !canEditRow(resource, record)) {
    return (
      <Card>
        <EmptyState
          icon={<Lock className="size-5" />}
          title="This record can’t be edited"
          description={`Its current status doesn’t allow changes. Use the actions on the ${resource.singular} page instead.`}
          action={
            <ButtonLink href={`/${resource.key}/${record.id}`}>
              Back to {resource.singular}
            </ButtonLink>
          }
          className="py-20"
        />
      </Card>
    );
  }
  return <FormBody key={id ?? 'new'} resource={resource} record={record} />;
}

function FormBody({ resource, record }: { resource: AnyResource; record?: Row }) {
  const ctx = useActionCtx();
  const router = useRouter();
  const mode = record ? 'edit' : 'create';
  const [values, setValues] = useState<Values>(() =>
    record ? structuredClone(record) : { ...(resource.defaults?.(ctx) ?? {}) },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const sections = resource.form ?? [];
  const main = sections.filter((s) => !s.aside);
  const aside = sections.filter((s) => s.aside);
  const backHref = record ? `/${resource.key}/${record.id}` : `/${resource.key}`;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (patch: Values) => {
    setValues((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });
  };

  const submit = async () => {
    if (saving) return;
    const fields = sections.flatMap((s) => s.fields);
    const custom = Object.entries(resource.validate?.(values, ctx, mode, record?.id) ?? {}).filter(
      (entry): entry is [string, string] => Boolean(entry[1]),
    );
    const found: Record<string, string> = {
      ...validateFields(fields, values, ctx, mode),
      ...Object.fromEntries(custom),
    };
    setErrors(found);
    const keys = Object.keys(found);
    if (keys.length) {
      ctx.toast({
        title: `Check ${keys.length} field${keys.length > 1 ? 's' : ''}`,
        description: found[keys[0]!],
        tone: 'error',
      });
      document.getElementById(`f-${keys[0]}`)?.focus();
      return;
    }
    setSaving(true);
    const prepared = resource.prepare ? resource.prepare(values, ctx, mode) : values;
    try {
      if (record) {
        await ctx.update(resource.key, record.id, prepared as never);
        ctx.toast({ title: `${titleCase(resource.singular)} saved` });
        setDirty(false);
        router.push(`/${resource.key}/${record.id}`);
      } else {
        const newId = await ctx.create(resource.key, prepared as never);
        await resource.afterCreate?.(ctx.get(resource.key, newId) as never, ctx);
        ctx.toast({ title: `${titleCase(resource.singular)} created` });
        setDirty(false);
        router.push(`/${resource.key}/${newId}`);
      }
    } catch (error) {
      ctx.toast({ title: 'Couldn’t save', description: errorMessage(error), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => (dirty ? setLeaving(true) : router.push(backHref));
  const title = record ? `Edit ${resource.title(record, ctx)}` : `New ${resource.singular}`;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="space-y-5 pb-20"
    >
      <PageHeader
        back={{ href: backHref, label: record ? resource.title(record, ctx) : resource.plural }}
        title={title}
        description={record ? undefined : resource.description}
        actions={
          <>
            <Button onClick={cancel}>Cancel</Button>
            <Button type="submit" variant="primary" icon={<Save />} loading={saving}>
              {record ? 'Save changes' : `Create ${resource.singular}`}
            </Button>
          </>
        }
      />
      <div
        className={
          aside.length ? 'grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]' : 'max-w-4xl'
        }
      >
        <div className="min-w-0 space-y-5">
          {main.map((section) => (
            <Card key={section.title}>
              <CardHeader title={section.title} description={section.description} />
              <div className="px-5 pb-5">
                <FormFields
                  fields={section.fields}
                  values={values}
                  onChange={change}
                  errors={errors}
                  mode={mode}
                  ctx={ctx}
                />
              </div>
            </Card>
          ))}
        </div>
        {aside.length > 0 && (
          <div className="space-y-5 lg:sticky lg:top-20">
            {aside.map((section) => (
              <Card key={section.title}>
                <CardHeader title={section.title} description={section.description} />
                <div className="px-5 pb-5">
                  <FormFields
                    fields={section.fields}
                    values={values}
                    onChange={change}
                    errors={errors}
                    mode={mode}
                    ctx={ctx}
                    narrow
                  />
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {dirty && (
        <div className="bg-surface/95 border-border shadow-pop animate-pop-in fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-xl border px-4 py-2.5 backdrop-blur">
          <p className="text-fg-2 text-[13px]">You have unsaved changes</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={cancel}>
              Discard
            </Button>
            <Button size="sm" type="submit" variant="primary">
              Save
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Discard unsaved changes?"
        description="Your edits to this form will be lost."
        confirmLabel="Discard changes"
        onConfirm={() => router.push(backHref)}
      />
    </form>
  );
}
