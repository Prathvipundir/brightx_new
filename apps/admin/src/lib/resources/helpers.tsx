import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar, StatusBadge, Thumb } from '@/components/ui/display';
import type { CollectionKey } from '../db';
import { statusMeta } from '../status';
import { formatDate, formatMoney, formatNumber, timeAgo, titleCase } from '../utils';
import type { ColumnDef, Ctx, FieldDef, FilterDef, Option } from './types';

type Row = { id: string };
const at = (row: Row, key: string) => (row as unknown as Record<string, unknown>)[key];

export const opts = (...values: string[]): Option[] =>
  values.map((value) => ({
    value,
    label: statusMeta(value).label === value ? titleCase(value) : statusMeta(value).label,
  }));
export const labelled = (entries: Record<string, string>): Option[] =>
  Object.entries(entries).map(([value, label]) => ({ value, label }));

/** Options sourced from another collection (for reference selects and filters). */
export function refOptions<K extends CollectionKey>(
  key: K,
  label: (row: Ctx['db'][K][number]) => string,
  filter?: (row: Ctx['db'][K][number]) => boolean,
) {
  return (ctx: Ctx): Option[] =>
    (ctx.db[key] as Ctx['db'][K][number][])
      .filter((row) => (filter ? filter(row) : true))
      .map((row) => ({ value: (row as { id: string }).id, label: label(row) }))
      .sort((a, b) => a.label.localeCompare(b.label));
}

export const mono = (value: ReactNode) => (
  <span className="text-fg-2 font-mono text-xs">{value}</span>
);
export const muted = (value: ReactNode) => <span className="text-fg-2">{value}</span>;

export function RefLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      onClick={(event) => event.stopPropagation()}
      className="text-fg hover:text-accent-text font-medium hover:underline"
    >
      {children}
    </Link>
  );
}

/* ---------------------------------- Columns -------------------------------- */

export function nameCol<T extends Row>(options: {
  header?: string;
  title: (row: T, ctx: Ctx) => string;
  sub?: (row: T, ctx: Ctx) => ReactNode;
  image?: (row: T) => string;
  avatar?: boolean;
  width?: string;
}): ColumnDef<T> {
  return {
    id: 'name',
    header: options.header ?? 'Name',
    pinned: true,
    width: options.width,
    sortValue: (row, ctx) => options.title(row, ctx).toLowerCase(),
    csv: (row, ctx) => options.title(row, ctx),
    cell: (row, ctx) => (
      <div className="flex min-w-0 items-center gap-3">
        {options.image && <Thumb src={options.image(row)} alt="" size={36} />}
        {options.avatar && <Avatar name={options.title(row, ctx)} />}
        <div className="min-w-0">
          <p className="text-fg truncate font-medium">{options.title(row, ctx)}</p>
          {options.sub && <p className="text-fg-3 truncate text-xs">{options.sub(row, ctx)}</p>}
        </div>
      </div>
    ),
  };
}

export function statusCol<T extends Row>(field = 'status', header = 'Status'): ColumnDef<T> {
  return {
    id: field,
    header,
    sortValue: (row) => String(at(row, field) ?? ''),
    cell: (row) => <StatusBadge value={String(at(row, field) ?? '')} />,
  };
}

export function dateCol<T extends Row>(
  field: string,
  header: string,
  options: { relative?: boolean; defaultHidden?: boolean; time?: boolean } = {},
): ColumnDef<T> {
  return {
    id: field,
    header,
    defaultHidden: options.defaultHidden,
    sortValue: (row) => String(at(row, field) ?? ''),
    cell: (row) => {
      const value = String(at(row, field) ?? '');
      if (!value) return muted('—');
      return (
        <span className="text-fg-2 whitespace-nowrap" title={formatDate(value, true)}>
          {options.relative ? timeAgo(value) : formatDate(value, options.time)}
        </span>
      );
    },
  };
}

export function moneyCol<T extends Row>(
  id: string,
  header: string,
  value?: (row: T, ctx: Ctx) => number,
  defaultHidden?: boolean,
): ColumnDef<T> {
  const get = value ?? ((row: T) => Number(at(row, id) ?? 0));
  return {
    id,
    header,
    align: 'right',
    defaultHidden,
    sortValue: get,
    cell: (row, ctx) => <span className="tabular">{formatMoney(get(row, ctx))}</span>,
  };
}

export function numberCol<T extends Row>(
  id: string,
  header: string,
  value?: (row: T, ctx: Ctx) => number,
  options: { defaultHidden?: boolean; suffix?: string } = {},
): ColumnDef<T> {
  const get = value ?? ((row: T) => Number(at(row, id) ?? 0));
  return {
    id,
    header,
    align: 'right',
    defaultHidden: options.defaultHidden,
    sortValue: get,
    cell: (row, ctx) => (
      <span className="tabular">
        {formatNumber(get(row, ctx))}
        {options.suffix}
      </span>
    ),
  };
}

export function textCol<T extends Row>(
  id: string,
  header: string,
  value?: (row: T, ctx: Ctx) => string,
  options: { defaultHidden?: boolean; mono?: boolean } = {},
): ColumnDef<T> {
  const get = value ?? ((row: T) => String(at(row, id) ?? ''));
  return {
    id,
    header,
    defaultHidden: options.defaultHidden,
    sortValue: (row, ctx) => get(row, ctx).toLowerCase(),
    csv: get,
    cell: (row, ctx) => {
      const text = get(row, ctx);
      if (!text) return muted('—');
      return options.mono ? mono(text) : <span className="text-fg-2">{text}</span>;
    },
  };
}

export const updatedCol = <T extends Row>() =>
  dateCol<T>('updatedAt', 'Updated', { relative: true, defaultHidden: true });
export const createdCol = <T extends Row>(header = 'Created') => dateCol<T>('createdAt', header);

/* ---------------------------------- Filters -------------------------------- */

export function statusFilter<T extends Row>(
  values: string[],
  field = 'status',
  label = 'Status',
): FilterDef<T> {
  return {
    id: field,
    label,
    type: 'multi',
    options: opts(...values),
    value: (row) => String(at(row, field) ?? ''),
  };
}

export function selectFilter<T extends Row>(
  id: string,
  label: string,
  options: Option[] | ((ctx: Ctx) => Option[]),
  value?: (row: T, ctx: Ctx) => string | string[],
): FilterDef<T> {
  return {
    id,
    label,
    type: 'multi',
    options,
    value: value ?? ((row) => String(at(row, id) ?? '')),
  };
}

export function dateFilter<T extends Row>(field = 'createdAt', label = 'Created'): FilterDef<T> {
  return { id: field, label, type: 'date', value: (row) => String(at(row, field) ?? '') };
}

/* ---------------------------------- Fields --------------------------------- */

export const field = (
  name: string,
  label: string,
  type: FieldDef['type'],
  extra: Partial<FieldDef> = {},
): FieldDef => ({ name, label, type, ...extra });

export function uniqueIn<K extends CollectionKey>(key: K, prop: string, message: string) {
  return (value: unknown, values: Record<string, unknown>, ctx: Ctx) => {
    if (!value) return undefined;
    const normalised = String(value).trim().toLowerCase();
    const clash = (ctx.db[key] as Row[]).find(
      (row) => row.id !== values.id && String(at(row, prop) ?? '').toLowerCase() === normalised,
    );
    return clash ? message : undefined;
  };
}

export const emailRule = (value: unknown) =>
  value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))
    ? 'Enter a valid email address.'
    : undefined;
export const urlRule = (value: unknown) =>
  value && !/^https?:\/\/[^\s]+\.[^\s]+/.test(String(value))
    ? 'Enter a full URL starting with https://'
    : undefined;
export const phoneRule = (value: unknown) =>
  value && !/^\+?[\d\s-]{10,15}$/.test(String(value)) ? 'Enter a valid phone number.' : undefined;
export const slugRule = (value: unknown) =>
  value && !/^[a-z0-9]+(?:[-/][a-z0-9]+)*$/.test(String(value))
    ? 'Use lowercase letters, numbers and hyphens only.'
    : undefined;
