'use client';

import { useState, type ReactNode } from 'react';
import {
  Field,
  Input,
  MultiSelect,
  Select,
  Switch,
  TagInput,
  Textarea,
} from '@/components/ui/controls';
import { Badge, Thumb } from '@/components/ui/display';
import type { Ctx, FieldDef, Option } from '@/lib/resources/types';
import { cn, formatDate, formatMoney, formatNumber } from '@/lib/utils';

export type Values = Record<string, unknown>;
type Mode = 'create' | 'edit';

const IST = 330 * 60_000;

/** ISO timestamp → value for <input type="date|datetime-local"> in IST. */
function toInput(value: unknown, type: 'date' | 'datetime'): string {
  if (!value) return '';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return type === 'date' ? text : `${text}T00:00`;
  const time = new Date(text).getTime();
  if (Number.isNaN(time)) return '';
  return new Date(time + IST).toISOString().slice(0, type === 'date' ? 10 : 16);
}

function fromInput(value: string, type: 'date' | 'datetime'): string {
  if (!value) return '';
  return new Date(`${value}${type === 'date' ? 'T00:00' : ''}:00+05:30`).toISOString();
}

export function optionsFor(def: FieldDef, ctx: Ctx, values: Values): Option[] {
  if (!def.options) return [];
  return typeof def.options === 'function' ? def.options(ctx, values) : def.options;
}

export const isReadOnly = (def: FieldDef, mode: Mode) =>
  typeof def.readOnly === 'function' ? def.readOnly(mode) : Boolean(def.readOnly);

/** Formatted, read-only rendering of a field value (detail pages, read-only inputs). */
export function displayValue(def: FieldDef, value: unknown, record: Values, ctx: Ctx): ReactNode {
  if (def.display) return def.display(value, record, ctx) ?? '—';
  const empty =
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0);
  if (empty && def.type !== 'switch' && def.type !== 'number' && def.type !== 'currency')
    return <span className="text-fg-3">—</span>;
  switch (def.type) {
    case 'currency':
      return formatMoney(Number(value ?? 0));
    case 'percent':
      return `${value}%`;
    case 'number':
      return `${formatNumber(Number(value ?? 0))}${def.suffix ? ` ${def.suffix}` : ''}`;
    case 'switch':
      return value ? 'Yes' : 'No';
    case 'date':
      return formatDate(String(value));
    case 'datetime':
      return formatDate(String(value), true);
    case 'password':
      return '••••••••';
    case 'select':
    case 'radio': {
      const options = optionsFor(def, ctx, record);
      return options.find((o) => o.value === String(value))?.label ?? String(value);
    }
    case 'multiselect': {
      const options = optionsFor(def, ctx, record);
      return (value as string[])
        .map((v) => options.find((o) => o.value === v)?.label ?? v)
        .join(', ');
    }
    case 'tags':
      return (
        <span className="flex flex-wrap gap-1">
          {(value as string[]).map((tag) => (
            <Badge key={tag}>{tag}</Badge>
          ))}
        </span>
      );
    case 'image':
      return (
        <span className="flex items-center gap-3">
          <Thumb src={String(value)} alt="" size={48} />
          <span className="text-fg-3 min-w-0 truncate text-xs">{String(value)}</span>
        </span>
      );
    case 'color':
      return (
        <span className="inline-flex items-center gap-2">
          <span
            className="border-border size-4 rounded border"
            style={{ background: String(value) }}
          />
          {String(value)}
        </span>
      );
    case 'textarea':
    case 'code':
      return (
        <span className={cn('whitespace-pre-line', def.type === 'code' && 'font-mono text-xs')}>
          {String(value)}
        </span>
      );
    case 'custom':
      return Array.isArray(value)
        ? `${value.length} item${value.length === 1 ? '' : 's'}`
        : String(value);
    default:
      return String(value);
  }
}

/** Required, numeric range and custom rules for visible fields. */
export function validateFields(
  fields: FieldDef[],
  values: Values,
  ctx: Ctx,
  mode: Mode,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const def of fields) {
    if (def.visible && !def.visible(values)) continue;
    if (isReadOnly(def, mode) && def.type !== 'custom') continue;
    const value = values[def.name];
    const empty =
      value === undefined ||
      value === null ||
      String(value).trim() === '' ||
      (Array.isArray(value) && value.length === 0);
    if (def.required && empty && def.type !== 'switch') {
      errors[def.name] = `${def.label} is required.`;
      continue;
    }
    if (!empty && ['number', 'currency', 'percent'].includes(def.type)) {
      const n = Number(value);
      if (Number.isNaN(n)) errors[def.name] = 'Enter a number.';
      else if (def.min !== undefined && n < def.min)
        errors[def.name] = `Must be at least ${def.min}.`;
      else if (def.max !== undefined && n > def.max)
        errors[def.name] = `Must be at most ${def.max}.`;
    }
    if (!errors[def.name] && def.validate) {
      const message = def.validate(value, values, ctx);
      if (message) errors[def.name] = message;
    }
  }
  return errors;
}

function Control({
  def,
  value,
  onChange,
  values,
  setValues,
  id,
  error,
  ctx,
}: {
  def: FieldDef;
  value: unknown;
  onChange: (v: unknown) => void;
  values: Values;
  setValues: (patch: Values) => void;
  id: string;
  error?: string;
  ctx: Ctx;
}) {
  const invalid = Boolean(error) || undefined;
  const text = value === undefined || value === null ? '' : String(value);
  switch (def.type) {
    case 'textarea':
    case 'code':
      return (
        <Textarea
          id={id}
          rows={def.rows ?? 4}
          value={text}
          placeholder={def.placeholder}
          aria-invalid={invalid}
          onChange={(e) => onChange(e.target.value)}
          className={def.type === 'code' ? 'font-mono text-[13px]' : undefined}
        />
      );
    case 'number':
    case 'currency':
    case 'percent':
      return (
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          value={text}
          min={def.min}
          max={def.max}
          step={def.step ?? (def.type === 'percent' ? 0.5 : 1)}
          placeholder={def.placeholder}
          aria-invalid={invalid}
          prefix={def.type === 'currency' ? '₹' : def.prefix}
          suffix={def.type === 'percent' ? '%' : def.suffix}
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
          className="tabular"
        />
      );
    case 'select':
      return (
        <Select
          id={id}
          value={text}
          aria-invalid={invalid}
          options={optionsFor(def, ctx, values)}
          placeholder={def.required && text ? undefined : (def.placeholder ?? 'Select…')}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'radio':
      return (
        <div role="radiogroup" aria-labelledby={`${id}-label`} className="flex flex-col gap-2">
          {optionsFor(def, ctx, values).map((option) => (
            <label
              key={option.value}
              className={cn(
                'border-border-strong flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors',
                text === option.value
                  ? 'border-accent bg-accent-soft/40 text-fg'
                  : 'text-fg-2 hover:bg-surface-2',
              )}
            >
              <input
                type="radio"
                name={id}
                value={option.value}
                checked={text === option.value}
                onChange={() => onChange(option.value)}
                className="accent-[var(--accent)]"
              />
              {option.label}
            </label>
          ))}
        </div>
      );
    case 'multiselect':
      return (
        <MultiSelect
          options={optionsFor(def, ctx, values)}
          value={(value as string[]) ?? []}
          onChange={onChange}
        />
      );
    case 'switch':
      return (
        <Switch
          checked={Boolean(value)}
          onChange={onChange}
          label={def.label}
          description={def.hint}
        />
      );
    case 'date':
    case 'datetime':
      return (
        <Input
          id={id}
          type={def.type === 'date' ? 'date' : 'datetime-local'}
          value={toInput(value, def.type)}
          aria-invalid={invalid}
          onChange={(e) => onChange(fromInput(e.target.value, def.type as 'date' | 'datetime'))}
        />
      );
    case 'time':
      return (
        <Input
          id={id}
          type="time"
          value={text}
          aria-invalid={invalid}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'tags':
      return (
        <TagInput
          id={id}
          value={(value as string[]) ?? []}
          onChange={onChange}
          placeholder={def.placeholder ?? 'Type and press Enter'}
        />
      );
    case 'color':
      return (
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={text || '#000000'}
            onChange={(e) => onChange(e.target.value)}
            className="border-border-strong h-9 w-12 cursor-pointer rounded-lg border bg-transparent p-1"
            aria-label={`${def.label} picker`}
          />
          <Input
            id={id}
            value={text}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={invalid}
          />
        </div>
      );
    case 'image':
      return (
        <div className="flex items-center gap-3">
          {text && /^https?:\/\//.test(text) && <Thumb src={text} alt="" size={40} />}
          <Input
            id={id}
            type="url"
            value={text}
            placeholder={def.placeholder ?? 'https://'}
            aria-invalid={invalid}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1"
          />
        </div>
      );
    case 'custom':
      return <>{def.render?.({ value, onChange, values, setValues, id, error })}</>;
    default:
      return (
        <Input
          id={id}
          type={
            def.type === 'password'
              ? 'password'
              : def.type === 'email'
                ? 'email'
                : def.type === 'url'
                  ? 'url'
                  : def.type === 'tel'
                    ? 'tel'
                    : 'text'
          }
          value={text}
          placeholder={def.placeholder}
          aria-invalid={invalid}
          prefix={def.prefix}
          suffix={def.suffix}
          autoComplete={def.type === 'password' ? 'new-password' : 'off'}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

const SPAN = { full: 'sm:col-span-6', half: 'sm:col-span-3', third: 'sm:col-span-2' } as const;

/** Grid of fields with derive/visibility handling. */
export function FormFields({
  fields,
  values,
  onChange,
  errors,
  mode,
  ctx,
  narrow,
}: {
  fields: FieldDef[];
  values: Values;
  onChange: (patch: Values) => void;
  errors: Record<string, string>;
  mode: Mode;
  ctx: Ctx;
  narrow?: boolean;
}) {
  // Derived fields (e.g. slug from name) follow their source until edited by hand.
  const [touched, setTouched] = useState<Set<string>>(
    () => new Set(mode === 'edit' ? fields.filter((f) => f.derive).map((f) => f.name) : []),
  );

  const change = (name: string, value: unknown) => {
    const patch: Values = { [name]: value };
    for (const def of fields) {
      if (def.derive?.from === name && !touched.has(def.name))
        patch[def.name] = def.derive.transform(String(value ?? ''));
    }
    if (fields.some((f) => f.name === name && f.derive))
      setTouched((prev) => new Set(prev).add(name));
    onChange(patch);
  };

  return (
    <div className={cn('grid grid-cols-1 gap-x-4 gap-y-4', !narrow && 'sm:grid-cols-6')}>
      {fields.map((def) => {
        if (def.visible && !def.visible(values)) return null;
        const span = narrow
          ? ''
          : SPAN[
              def.span ??
                (['textarea', 'code', 'multiselect', 'custom', 'image', 'tags', 'radio'].includes(
                  def.type,
                )
                  ? 'full'
                  : 'half')
            ];
        const readOnly = isReadOnly(def, mode);
        if (readOnly && def.type !== 'custom') {
          return (
            <div key={def.name} className={cn('flex min-w-0 flex-col gap-1.5', span)}>
              <span className="text-fg text-[13px] font-medium">{def.label}</span>
              <div className="bg-surface-2 border-border text-fg-2 flex min-h-9 items-center rounded-lg border px-3 py-1.5 text-sm">
                {displayValue(def, values[def.name], values, ctx)}
              </div>
              {def.hint && <p className="text-fg-3 text-xs">{def.hint}</p>}
            </div>
          );
        }
        if (readOnly && def.type === 'custom') {
          return (
            <div key={def.name} className={cn('flex min-w-0 flex-col gap-1.5', span)}>
              <span className="text-fg text-[13px] font-medium">{def.label}</span>
              <div className="text-fg-2 text-sm">
                {displayValue(def, values[def.name], values, ctx)}
              </div>
            </div>
          );
        }
        if (def.type === 'switch') {
          return (
            <div key={def.name} className={cn('flex flex-col gap-1', span)}>
              <Control
                def={def}
                value={values[def.name]}
                onChange={(v) => change(def.name, v)}
                values={values}
                setValues={onChange}
                id={`f-${def.name}`}
                ctx={ctx}
              />
              {errors[def.name] && <p className="text-danger text-xs">{errors[def.name]}</p>}
            </div>
          );
        }
        return (
          <Field
            key={def.name}
            id={`f-${def.name}`}
            label={<span id={`f-${def.name}-label`}>{def.label}</span>}
            hint={def.type === 'custom' ? undefined : def.hint}
            error={errors[def.name]}
            required={def.required}
            className={span}
          >
            {(id) => (
              <Control
                def={def}
                value={values[def.name]}
                onChange={(v) => change(def.name, v)}
                values={values}
                setValues={onChange}
                id={id}
                error={errors[def.name]}
                ctx={ctx}
              />
            )}
          </Field>
        );
      })}
    </div>
  );
}
