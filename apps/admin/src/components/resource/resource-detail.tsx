'use client';

import { FileQuestion, MoreHorizontal, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, ButtonLink, IconButton } from '@/components/ui/button';
import {
  Card,
  CardHeader,
  DescriptionList,
  EmptyState,
  StatusBadge,
  Thumb,
} from '@/components/ui/display';
import { Menu, Tabs } from '@/components/ui/overlay';
import { getResource } from '@/lib/resources';
import { useCtx } from '@/lib/resources/ctx';
import type { ActionDef, AnyResource, Ctx } from '@/lib/resources/types';
import { useAdmin, useEnsure, useLoaded } from '@/lib/store';
import { cn, formatDate, timeAgo, titleCase } from '@/lib/utils';
import { canEditRow, rowMenuItems, useActionRunner } from './actions';
import { displayValue } from './fields';
import { PageHeader } from './page-header';
import { DetailSkeleton } from './skeletons';

type Row = { id: string } & Record<string, unknown>;

export function ResourceDetail({ resourceKey, id }: { resourceKey: string; id: string }) {
  const resource = getResource(resourceKey)!;
  useEnsure([resource.key]);
  const hydrated = useLoaded([resource.key]);
  const loadRecord = useAdmin((state) => state.loadRecord);
  useEffect(() => {
    // Lists carry a summary; the detail page loads the full record (timeline, notes…).
    void loadRecord(resource.key, id).catch(() => {});
  }, [loadRecord, resource.key, id]);
  const ctx = useCtx();
  if (!hydrated) return <DetailSkeleton />;
  const row = ctx.get(resource.key, id) as Row | undefined;
  if (!row) return <NotFound resource={resource} id={id} />;
  return <DetailBody resource={resource} row={row} ctx={ctx} />;
}

export function NotFound({ resource, id }: { resource: AnyResource; id: string }) {
  return (
    <Card>
      <EmptyState
        icon={<FileQuestion className="size-5" />}
        title={`${titleCase(resource.singular)} not found`}
        description={`There’s no ${resource.singular} with ID ${id}. It may have been deleted.`}
        action={
          <ButtonLink href={`/${resource.key}`}>Back to {resource.plural.toLowerCase()}</ButtonLink>
        }
        className="py-20"
      />
    </Card>
  );
}

/** Header with title, status, primary actions, edit and an overflow menu. Shared by custom detail pages. */
export function DetailHeader({
  resource,
  row,
  ctx,
  extra,
}: {
  resource: AnyResource;
  row: Row;
  ctx: Ctx;
  extra?: ReactNode;
}) {
  const router = useRouter();
  const { trigger, element } = useActionRunner();
  const primary = ((resource.actions ?? []) as ActionDef<Row>[])
    .filter((a) => a.primary && (!a.visible || a.visible(row, ctx)))
    .slice(0, 2);
  const status = resource.status?.(row);
  const image = resource.image?.(row);
  const menu = rowMenuItems(resource, row, ctx, trigger, {
    excludePrimary: true,
    onDeleted: () => router.push(`/${resource.key}`),
  });

  return (
    <>
      <PageHeader
        back={{ href: `/${resource.key}`, label: resource.plural }}
        title={resource.title(row, ctx)}
        description={resource.subtitle?.(row, ctx)}
        media={image ? <Thumb src={image} alt="" size={56} className="rounded-xl" /> : undefined}
        meta={
          <>
            {status && <StatusBadge value={status} />}
            {extra}
          </>
        }
        actions={
          <>
            {primary.map((action) => {
              const Icon = action.icon;
              return (
                <Button
                  key={action.id}
                  variant={action.tone === 'danger' ? 'danger' : 'secondary'}
                  icon={Icon ? <Icon /> : undefined}
                  onClick={() => trigger(action, [row])}
                >
                  {action.label}
                </Button>
              );
            })}
            {canEditRow(resource, row) && (
              <ButtonLink
                href={`/${resource.key}/${row.id}/edit`}
                variant="primary"
                icon={<Pencil />}
              >
                Edit
              </ButtonLink>
            )}
            {menu.length > 0 && (
              <Menu
                width="w-60"
                trigger={(props) => (
                  <IconButton
                    {...props}
                    label="More actions"
                    className="border-border-strong bg-surface shadow-card border"
                  >
                    <MoreHorizontal />
                  </IconButton>
                )}
                items={menu}
              />
            )}
          </>
        }
      />
      {element}
    </>
  );
}

export function SummaryStrip({
  items,
}: {
  items: { label: string; value: ReactNode; hint?: ReactNode }[];
}) {
  if (!items.length) return null;
  return (
    <Card
      className={cn(
        'divide-border grid grid-cols-2 divide-y sm:divide-y-0',
        items.length >= 4
          ? 'lg:grid-cols-4'
          : items.length === 3
            ? 'sm:grid-cols-3'
            : 'sm:grid-cols-2',
        'sm:divide-x',
      )}
    >
      {items.map((item) => (
        <div key={item.label} className="min-w-0 px-5 py-4">
          <p className="text-fg-2 text-xs font-medium">{item.label}</p>
          <div className="text-fg mt-1 text-lg font-semibold tracking-tight">{item.value}</div>
          {item.hint && <p className="text-fg-3 mt-0.5 truncate text-xs">{item.hint}</p>}
        </div>
      ))}
    </Card>
  );
}

function DetailBody({ resource, row, ctx }: { resource: AnyResource; row: Row; ctx: Ctx }) {
  const detail = resource.detail ?? {};
  const tabs = [
    ...(detail.hideDetails || !resource.form ? [] : [{ id: 'details', label: 'Details' }]),
    ...(detail.tabs ?? []).map((t) => ({ id: t.id, label: t.label, count: t.count?.(row, ctx) })),
  ];
  const [tab, setTab] = useState(tabs[0]?.id ?? '');
  const Custom = detail.component as ((props: { row: Row }) => ReactNode) | undefined;

  if (Custom) {
    return (
      <div className="space-y-5">
        <DetailHeader resource={resource} row={row} ctx={ctx} />
        <Custom row={row} />
      </div>
    );
  }

  const current = detail.tabs?.find((t) => t.id === tab);
  return (
    <div className="space-y-5">
      <DetailHeader resource={resource} row={row} ctx={ctx} />
      {detail.summary && <SummaryStrip items={detail.summary(row, ctx)} />}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          {tabs.length > 1 && <Tabs tabs={tabs} value={tab} onChange={setTab} />}
          {tab === 'details' ? (
            <GeneratedDetails resource={resource} row={row} ctx={ctx} />
          ) : current ? (
            <Card className="overflow-hidden">{current.render(row, ctx)}</Card>
          ) : null}
        </div>
        <aside className="space-y-5">
          <RecordInfo row={row} />
          <ActivityFeed resource={resource.key} id={row.id} />
        </aside>
      </div>
    </div>
  );
}

export function GeneratedDetails({
  resource,
  row,
  ctx,
}: {
  resource: AnyResource;
  row: Row;
  ctx: Ctx;
}) {
  return (
    <div className="space-y-4">
      {(resource.form ?? []).map((section) => {
        const items = section.fields
          .filter((f) => !f.hideOnDetail && (!f.visible || f.visible(row)))
          .map((f) => ({
            label: f.label,
            value: displayValue(f, row[f.name], row, ctx),
            wide: f.span === 'full' || f.type === 'textarea' || f.type === 'custom',
          }));
        if (!items.length) return null;
        return (
          <Card key={section.title}>
            <CardHeader title={section.title} />
            <div className="px-5 pb-5">
              <DescriptionList items={items} />
            </div>
          </Card>
        );
      })}
    </div>
  );
}

export function RecordInfo({ row }: { row: Row }) {
  return (
    <Card>
      <CardHeader title="Record" />
      <dl className="space-y-2.5 px-5 pb-5 text-[13px]">
        <div className="flex justify-between gap-3">
          <dt className="text-fg-2">ID</dt>
          <dd className="text-fg font-mono text-xs">{row.id}</dd>
        </div>
        {typeof row.createdAt === 'string' && row.createdAt && (
          <div className="flex justify-between gap-3">
            <dt className="text-fg-2">Created</dt>
            <dd className="text-fg text-right">{formatDate(row.createdAt, true)}</dd>
          </div>
        )}
        {typeof row.updatedAt === 'string' && row.updatedAt && (
          <div className="flex justify-between gap-3">
            <dt className="text-fg-2">Last updated</dt>
            <dd className="text-fg text-right" title={formatDate(row.updatedAt, true)}>
              {timeAgo(row.updatedAt)}
            </dd>
          </div>
        )}
      </dl>
    </Card>
  );
}

/** Audit-log entries for one record. */
export function ActivityFeed({
  resource,
  id,
  limit = 8,
}: {
  resource: string;
  id: string;
  limit?: number;
}) {
  useEnsure(['audit-logs']);
  const logs = useAdmin((state) => state.db['audit-logs']);
  const entries = logs.filter((log) => log.resource === resource && log.recordId === id);
  return (
    <Card>
      <CardHeader
        title="Activity"
        action={
          entries.length > limit && (
            <Link
              href={`/audit-logs?resource=${resource}`}
              className="text-accent-text text-xs font-medium hover:underline"
            >
              View all
            </Link>
          )
        }
      />
      {entries.length === 0 ? (
        <p className="text-fg-3 px-5 pb-5 text-[13px]">No changes recorded yet.</p>
      ) : (
        <ol className="px-5 pb-4">
          {entries.slice(0, limit).map((log, index) => (
            <li key={log.id} className="relative flex gap-3 pb-4 last:pb-0">
              {index < Math.min(entries.length, limit) - 1 && (
                <span className="bg-border absolute top-5 bottom-0 left-[5px] w-px" aria-hidden />
              )}
              <span
                className={cn(
                  'relative mt-1.5 size-[11px] shrink-0 rounded-full border-2',
                  log.action === 'create'
                    ? 'border-success bg-success-soft'
                    : log.action === 'delete'
                      ? 'border-danger bg-danger-soft'
                      : 'border-border-strong bg-surface',
                )}
                aria-hidden
              />
              <div className="min-w-0 text-[13px]">
                <p className="text-fg">
                  <span className="font-medium">{log.actorName}</span>{' '}
                  <span className="text-fg-2">{verb(log.action)}</span>
                </p>
                {log.changes.slice(0, 3).map((change) => (
                  <p key={change.field} className="text-fg-3 truncate text-xs">
                    {change.field}: <span className="line-through">{change.from}</span> →{' '}
                    <span className="text-fg-2">{change.to}</span>
                  </p>
                ))}
                {log.changes.length > 3 && (
                  <p className="text-fg-3 text-xs">+{log.changes.length - 3} more</p>
                )}
                <Link
                  href={`/audit-logs/${log.id}`}
                  className="text-fg-3 hover:text-fg text-xs"
                  title={formatDate(log.createdAt, true)}
                >
                  {timeAgo(log.createdAt)}
                </Link>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function verb(action: string): string {
  const map: Record<string, string> = {
    create: 'created this record',
    update: 'made changes',
    delete: 'deleted it',
    status: 'changed the status',
    note: 'added a note',
  };
  return map[action] ?? titleCase(action.replace(/-/g, ' ')).toLowerCase();
}
