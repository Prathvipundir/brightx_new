'use client';

import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Check, ChevronDown, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

const fieldBase =
  'peer w-full rounded-xl bg-paper px-4 text-sm text-ink ring-1 ring-line transition-shadow duration-200 placeholder:text-subtle hover:ring-line-strong focus:ring-2 focus:ring-forest focus:outline-none disabled:bg-sand/50 disabled:text-muted aria-invalid:ring-danger';

interface FieldProps {
  label: string;
  error?: string;
  hint?: ReactNode;
  className?: string;
  optional?: boolean;
}

function FieldShell({
  id,
  label,
  error,
  hint,
  optional,
  className,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label
        htmlFor={id}
        className="text-ink-soft flex items-baseline justify-between text-xs font-medium tracking-wide"
      >
        <span>{label}</span>
        {optional && <span className="text-subtle font-normal">Optional</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="animate-fade-in text-danger text-xs" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-muted text-xs">{hint}</p>
      )}
    </div>
  );
}

export function TextField({
  label,
  error,
  hint,
  optional,
  className,
  type = 'text',
  ...props
}: FieldProps & Omit<ComponentProps<'input'>, 'className'>) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const isPassword = type === 'password';
  return (
    <FieldShell
      id={id}
      label={label}
      error={error}
      hint={hint}
      optional={optional}
      className={className}
    >
      <div className="relative">
        <input
          id={id}
          type={isPassword && visible ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn(fieldBase, 'h-12', isPassword && 'pr-12')}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((value) => !value)}
            className="text-muted hover:text-ink absolute inset-y-0 right-0 grid w-12 place-items-center"
            aria-label={visible ? 'Hide password' : 'Show password'}
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        )}
      </div>
    </FieldShell>
  );
}

export function TextArea({
  label,
  error,
  hint,
  optional,
  className,
  ...props
}: FieldProps & Omit<ComponentProps<'textarea'>, 'className'>) {
  const id = useId();
  return (
    <FieldShell
      id={id}
      label={label}
      error={error}
      hint={hint}
      optional={optional}
      className={className}
    >
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        className={cn(fieldBase, 'min-h-32 resize-y py-3 leading-6')}
        {...props}
      />
    </FieldShell>
  );
}

export function SelectField({
  label,
  error,
  hint,
  optional,
  className,
  options,
  placeholder,
  ...props
}: FieldProps &
  Omit<ComponentProps<'select'>, 'className'> & {
    options: { label: string; value: string }[] | string[];
    placeholder?: string;
  }) {
  const id = useId();
  const normalised = options.map((option) =>
    typeof option === 'string' ? { label: option, value: option } : option,
  );
  return (
    <FieldShell
      id={id}
      label={label}
      error={error}
      hint={hint}
      optional={optional}
      className={className}
    >
      <div className="relative">
        <select
          id={id}
          aria-invalid={error ? true : undefined}
          className={cn(fieldBase, 'h-12 appearance-none pr-10')}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {normalised.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown className="text-muted pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2" />
      </div>
    </FieldShell>
  );
}

export function Checkbox({
  label,
  description,
  className,
  ...props
}: { label: ReactNode; description?: ReactNode } & Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <label className={cn('group flex cursor-pointer items-start gap-3 text-sm', className)}>
      <span className="relative mt-0.5 grid size-[18px] shrink-0 place-items-center">
        <input
          type="checkbox"
          className="peer bg-paper ring-line-strong checked:bg-forest checked:ring-forest group-hover:ring-forest absolute inset-0 cursor-pointer appearance-none rounded-[5px] ring-1 transition"
          {...props}
        />
        <Check
          className="text-ivory pointer-events-none relative size-3 opacity-0 transition-opacity peer-checked:opacity-100"
          strokeWidth={3}
        />
      </span>
      <span>
        <span className="text-ink">{label}</span>
        {description && <span className="text-muted mt-0.5 block text-xs">{description}</span>}
      </span>
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-6 py-4">
      <div>
        <p className="text-ink text-sm">{label}</p>
        {description && <p className="text-muted mt-0.5 text-xs">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-300',
          checked ? 'bg-forest' : 'bg-line-strong',
        )}
      >
        <span
          className={cn(
            'bg-paper shadow-soft ease-premium absolute top-0.5 left-0.5 size-5 rounded-full transition-transform duration-300',
            checked && 'translate-x-5',
          )}
        />
      </button>
    </div>
  );
}

export function RadioCard({
  checked,
  onChange,
  name,
  value,
  title,
  description,
  aside,
  icon,
}: {
  checked: boolean;
  onChange: (value: string) => void;
  name: string;
  value: string;
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <label
      className={cn(
        'bg-paper flex cursor-pointer items-start gap-4 rounded-2xl p-4 ring-1 transition-all duration-200 md:p-5',
        checked ? 'ring-forest bg-mint-soft/40 ring-2' : 'ring-line hover:ring-line-strong',
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        className="accent-forest mt-0.5 size-4 shrink-0"
      />
      {icon && <span className="text-ink-soft">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="text-ink block text-sm font-medium">{title}</span>
        {description && (
          <span className="text-muted mt-1 block text-xs leading-5">{description}</span>
        )}
      </span>
      {aside && <span className="text-ink shrink-0 text-sm">{aside}</span>}
    </label>
  );
}
