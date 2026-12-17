'use client';

import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const inputClasses =
  'h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-fg shadow-card outline-none transition placeholder:text-fg-3 focus:border-accent focus:ring-3 focus:ring-[var(--ring)] disabled:bg-surface-2 disabled:text-fg-3 aria-invalid:border-danger';

/** Label + control + hint/error. Pass `htmlFor` through to the control via render prop id. */
export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
  id,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: (id: string) => ReactNode;
  className?: string;
  id?: string;
}) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={fieldId} className="text-fg text-[13px] font-medium">
          {label}
          {required && <span className="text-danger ml-0.5">*</span>}
        </label>
      )}
      {children(fieldId)}
      {error ? (
        <p className="text-danger text-xs" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-fg-3 text-xs">{hint}</p>
      )}
    </div>
  );
}

export function Input({
  className,
  prefix,
  suffix,
  ...props
}: Omit<ComponentProps<'input'>, 'prefix'> & { prefix?: ReactNode; suffix?: ReactNode }) {
  if (!prefix && !suffix) return <input className={cn(inputClasses, className)} {...props} />;
  return (
    <div className={cn('relative flex items-center', className)}>
      {prefix && (
        <span className="text-fg-3 pointer-events-none absolute left-3 text-sm">{prefix}</span>
      )}
      <input className={cn(inputClasses, prefix ? 'pl-7' : '', suffix ? 'pr-10' : '')} {...props} />
      {suffix && (
        <span className="text-fg-3 pointer-events-none absolute right-3 text-sm">{suffix}</span>
      )}
    </div>
  );
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(inputClasses, 'h-auto min-h-20 py-2 leading-relaxed', className)}
      {...props}
    />
  );
}

export function Select({
  className,
  options,
  placeholder,
  ...props
}: ComponentProps<'select'> & {
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <select className={cn(inputClasses, 'appearance-none pr-8')} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className="text-fg-3 pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2" />
    </div>
  );
}

export function Checkbox({
  checked,
  indeterminate,
  onChange,
  label,
  description,
  className,
  disabled,
  ...rest
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  className?: string;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  const box = (
    <span
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={rest['aria-label']}
      aria-disabled={disabled}
      tabIndex={0}
      onClick={(event) => {
        event.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          if (!disabled) onChange(!checked);
        }
      }}
      className={cn(
        'grid size-4 shrink-0 cursor-pointer place-items-center rounded border transition-colors',
        checked || indeterminate
          ? 'border-accent bg-accent text-on-accent'
          : 'border-border-strong bg-surface hover:border-fg-3',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      {indeterminate ? (
        <span className="h-0.5 w-2 rounded bg-current" />
      ) : (
        checked && <Check className="size-3" strokeWidth={3} />
      )}
    </span>
  );
  if (!label) return box;
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5', className)}>
      <span className="pt-0.5">{box}</span>
      <span>
        <span className="text-fg block text-sm">{label}</span>
        {description && <span className="text-fg-3 block text-xs">{description}</span>}
      </span>
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  const control = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50',
        checked ? 'bg-accent' : 'bg-surface-3 ring-border-strong ring-1 ring-inset',
      )}
    >
      <span
        className={cn(
          'size-4 rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-[18px]' : 'translate-x-0.5',
        )}
      />
    </button>
  );
  if (!label) return control;
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="text-fg block text-sm font-medium">{label}</span>
        {description && <span className="text-fg-3 mt-0.5 block text-xs">{description}</span>}
      </label>
      {control}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className={cn('relative', className)}>
      <Search className="text-fg-3 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn(inputClasses, 'pr-8 pl-9 [&::-webkit-search-cancel-button]:hidden')}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="text-fg-3 hover:text-fg absolute top-1/2 right-2.5 -translate-y-1/2"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

/** Free-text chips (tags, emails, keywords). Enter or comma adds; Backspace removes the last. */
export function TagInput({
  value,
  onChange,
  placeholder = 'Type and press Enter',
  id,
  suggestions,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  id?: string;
  suggestions?: string[];
}) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const tag = raw.trim();
    if (tag && !value.includes(tag)) onChange([...value, tag]);
    setDraft('');
  };
  const listId = useId();
  return (
    <div className={cn(inputClasses, 'flex h-auto min-h-9 flex-wrap items-center gap-1.5 py-1.5')}>
      {value.map((tag) => (
        <span
          key={tag}
          className="bg-surface-2 text-fg ring-border inline-flex items-center gap-1 rounded-md py-0.5 pr-1 pl-2 text-xs ring-1"
        >
          {tag}
          <button
            type="button"
            onClick={() => onChange(value.filter((item) => item !== tag))}
            aria-label={`Remove ${tag}`}
            className="text-fg-3 hover:text-fg"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        list={suggestions ? listId : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            add(draft);
          } else if (event.key === 'Backspace' && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => draft && add(draft)}
        placeholder={value.length ? '' : placeholder}
        className="min-w-24 flex-1 bg-transparent text-sm outline-none"
      />
      {suggestions && (
        <datalist id={listId}>
          {suggestions.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
      )}
    </div>
  );
}

/** Checkbox list for choosing several options (multi-select with search when long). */
export function MultiSelect({
  options,
  value,
  onChange,
  columns = 2,
}: {
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  columns?: 1 | 2 | 3;
}) {
  const [query, setQuery] = useState('');
  const shown = options.filter((option) =>
    option.label.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="border-border-strong bg-surface rounded-lg border">
      {options.length > 10 && (
        <div className="border-border border-b p-2">
          <SearchInput value={query} onChange={setQuery} placeholder="Filter options" />
        </div>
      )}
      <div
        className={cn(
          'grid max-h-52 scrollbar-thin gap-x-4 gap-y-2 overflow-y-auto p-3',
          columns === 1 ? 'grid-cols-1' : columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3',
        )}
      >
        {shown.map((option) => (
          <Checkbox
            key={option.value}
            label={option.label}
            checked={value.includes(option.value)}
            onChange={(checked) =>
              onChange(
                checked ? [...value, option.value] : value.filter((item) => item !== option.value),
              )
            }
          />
        ))}
        {!shown.length && <p className="text-fg-3 text-xs">No options match.</p>}
      </div>
      <div className="border-border text-fg-3 flex items-center justify-between border-t px-3 py-1.5 text-xs">
        <span>{value.length} selected</span>
        <span className="flex gap-3">
          <button
            type="button"
            className="hover:text-fg"
            onClick={() => onChange(options.map((option) => option.value))}
          >
            Select all
          </button>
          <button type="button" className="hover:text-fg" onClick={() => onChange([])}>
            Clear
          </button>
        </span>
      </div>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  label,
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="bg-surface-2 ring-border inline-flex rounded-lg p-0.5 ring-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-md font-medium whitespace-nowrap transition-colors',
            size === 'sm' ? 'h-6 px-2 text-xs' : 'h-8 px-3 text-[13px]',
            value === option.value ? 'bg-surface text-fg shadow-card' : 'text-fg-2 hover:text-fg',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
