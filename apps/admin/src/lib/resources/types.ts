import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { CollectionKey, Database } from '../db';
import type { api } from '../api/client';
import type { RecordOf } from '../store';
import type { Tone } from '../status';

export interface Option {
  value: string;
  label: string;
}

/** Read-only context handed to every renderer: the database plus fast lookups. */
export interface Ctx {
  db: Database;
  get: <K extends CollectionKey>(key: K, id: string) => RecordOf<K> | undefined;
}

/** Mutations available to workflow actions. */
export interface ActionCtx extends Ctx {
  create: <K extends CollectionKey>(
    key: K,
    record: Partial<RecordOf<K>>,
    label?: string,
  ) => Promise<string>;
  update: <K extends CollectionKey>(
    key: K,
    id: string,
    patch: Partial<RecordOf<K>>,
    options?: { action?: string; label?: string; silent?: boolean },
  ) => Promise<void>;
  updateMany: <K extends CollectionKey>(
    key: K,
    ids: string[],
    patch: Partial<RecordOf<K>>,
    action?: string,
  ) => Promise<void>;
  remove: <K extends CollectionKey>(key: K, ids: string[]) => Promise<void>;
  /** Calls the BrightX API directly (for workflow endpoints). */
  api: typeof api;
  /** Reloads collections after a workflow call changed them. */
  refresh: (...keys: CollectionKey[]) => Promise<void>;
  /** Reloads one record in full (e.g. an order with its timeline). */
  reload: (key: CollectionKey, id: string) => Promise<void>;
  audit: (entry: {
    action: string;
    resource: string;
    recordId: string;
    recordLabel: string;
    changes?: { field: string; from: string; to: string }[];
  }) => void;
  toast: (toast: {
    title: string;
    description?: string;
    tone?: 'success' | 'error' | 'info';
    duration?: number;
  }) => void;
  navigate: (href: string) => void;
}

export type FieldType =
  | 'text'
  | 'email'
  | 'url'
  | 'tel'
  | 'password'
  | 'textarea'
  | 'code'
  | 'number'
  | 'currency'
  | 'percent'
  | 'select'
  | 'radio'
  | 'multiselect'
  | 'switch'
  | 'date'
  | 'datetime'
  | 'time'
  | 'tags'
  | 'color'
  | 'image'
  | 'custom';

export interface CustomFieldProps<V = unknown> {
  value: V;
  onChange: (value: V) => void;
  values: Record<string, unknown>;
  setValues: (patch: Record<string, unknown>) => void;
  id: string;
  error?: string;
}

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  options?: Option[] | ((ctx: Ctx, values: Record<string, unknown>) => Option[]);
  min?: number;
  max?: number;
  step?: number;
  rows?: number;
  /** Grid span inside the section (default half on wide screens). */
  span?: 'half' | 'full' | 'third';
  readOnly?: boolean | ((mode: 'create' | 'edit') => boolean);
  visible?: (values: Record<string, unknown>) => boolean;
  validate?: (value: unknown, values: Record<string, unknown>, ctx: Ctx) => string | undefined;
  /** Auto-fill from another field while this one is untouched (e.g. slug from name). */
  derive?: { from: string; transform: (value: string) => string };
  /** Display the value on the detail page (defaults to a formatted value). */
  display?: (value: unknown, record: Record<string, unknown>, ctx: Ctx) => ReactNode;
  render?: (props: CustomFieldProps) => ReactNode;
  prefix?: string;
  suffix?: string;
  /** Exclude from the read-only "details" rendering on the detail page. */
  hideOnDetail?: boolean;
}

export interface FormSection {
  title: string;
  description?: string;
  fields: FieldDef[];
  /** Render in the narrow right-hand column of the form. */
  aside?: boolean;
}

export interface ColumnDef<T> {
  id: string;
  header: string;
  cell: (row: T, ctx: Ctx) => ReactNode;
  sortValue?: (row: T, ctx: Ctx) => string | number;
  /** Value used in CSV exports (defaults to sortValue). */
  csv?: (row: T, ctx: Ctx) => string | number;
  align?: 'left' | 'right' | 'center';
  width?: string;
  defaultHidden?: boolean;
  /** Can't be hidden from the column menu. */
  pinned?: boolean;
}

export type FilterDef<T> =
  | {
      id: string;
      label: string;
      type: 'select' | 'multi';
      options: Option[] | ((ctx: Ctx) => Option[]);
      value: (row: T, ctx: Ctx) => string | string[];
    }
  | {
      id: string;
      label: string;
      type: 'boolean';
      value: (row: T, ctx: Ctx) => boolean;
      trueLabel?: string;
      falseLabel?: string;
    }
  | {
      id: string;
      label: string;
      type: 'range';
      value: (row: T, ctx: Ctx) => number;
      prefix?: string;
    }
  | { id: string; label: string; type: 'date'; value: (row: T, ctx: Ctx) => string };

export interface ActionDef<T> {
  id: string;
  label: string;
  icon?: LucideIcon;
  tone?: 'danger' | 'primary';
  /** Show on the detail page header as a button (otherwise in the overflow menu). */
  primary?: boolean;
  visible?: (row: T, ctx: Ctx) => boolean;
  /** Available as a bulk action on the list page. */
  bulk?: boolean;
  confirm?: {
    title: string | ((rows: T[]) => string);
    description?: string | ((rows: T[]) => string);
    confirmLabel?: string;
  };
  form?: {
    title: string | ((rows: T[]) => string);
    description?: string | ((rows: T[], ctx: Ctx) => string);
    fields: FieldDef[];
    initial?: (rows: T[], ctx: Ctx) => Record<string, unknown>;
    submitLabel?: string;
  };
  run: (rows: T[], ctx: ActionCtx, values: Record<string, unknown>) => void | Promise<void>;
}

export interface StatDef {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  /** Applies these filters when the tile is clicked. */
  filter?: Record<string, string | undefined>;
}

export interface DetailTab<T> {
  id: string;
  label: string;
  count?: (row: T, ctx: Ctx) => number;
  render: (row: T, ctx: Ctx) => ReactNode;
}

export interface ResourceConfig<T extends { id: string }> {
  key: CollectionKey;
  /** Permission module this resource belongs to (roles matrix). */
  module: string;
  singular: string;
  plural: string;
  description: string;
  icon: LucideIcon;
  idPrefix: string;
  /** Sibling resources shown as tabs above the list (e.g. Users | Roles). */
  siblings?: { key: string; label: string }[];
  title: (row: T, ctx: Ctx) => string;
  subtitle?: (row: T, ctx: Ctx) => ReactNode;
  image?: (row: T) => string;
  status?: (row: T) => string;
  searchText: (row: T, ctx: Ctx) => string;
  columns: ColumnDef<T>[];
  filters?: FilterDef<T>[];
  defaultSort: { id: string; desc: boolean };
  stats?: (rows: T[], ctx: Ctx) => StatDef[];
  form?: FormSection[];
  defaults?: (ctx: Ctx) => Partial<T>;
  validate?: (
    values: Record<string, unknown>,
    ctx: Ctx,
    mode: 'create' | 'edit',
    id?: string,
  ) => Record<string, string | undefined>;
  /** Before saving: derive computed fields. */
  prepare?: (
    values: Record<string, unknown>,
    ctx: Ctx,
    mode: 'create' | 'edit',
  ) => Record<string, unknown>;
  /** Side effects after a record is created from the form (e.g. ship an order). */
  afterCreate?: (record: T, ctx: ActionCtx) => void | Promise<void>;
  /** Activate/deactivate toggle (soft delete). */
  toggle?: {
    field: string;
    on: string;
    off: string;
    deactivateLabel?: string;
    activateLabel?: string;
  };
  canCreate?: boolean;
  canEdit?: boolean | ((row: T) => boolean);
  canDelete?: boolean | string | ((row: T, ctx: Ctx) => boolean | string);
  /** Replace "Add" with a custom route (e.g. order composer). */
  createHref?: string;
  actions?: ActionDef<T>[];
  detail?: {
    summary?: (row: T, ctx: Ctx) => { label: string; value: ReactNode; hint?: ReactNode }[];
    tabs?: DetailTab<T>[];
    /** Hide the generated "Details" tab (when a custom tab covers it). */
    hideDetails?: boolean;
    /** A completely custom page body. */
    component?: (props: { row: T }) => ReactNode;
  };
}

export type AnyResource = ResourceConfig<{ id: string } & Record<string, unknown>>;
