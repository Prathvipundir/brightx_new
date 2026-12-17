import Image from 'next/image';
import type { ComponentProps, ReactNode } from 'react';
import { statusMeta, type Tone } from '@/lib/status';
import { cn, initials } from '@/lib/utils';

const TONES: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-fg-2 ring-border',
  success: 'bg-success-soft text-success ring-success/20',
  warning: 'bg-warning-soft text-warning ring-warning/20',
  danger: 'bg-danger-soft text-danger ring-danger/20',
  info: 'bg-info-soft text-info ring-info/20',
  accent: 'bg-accent-soft text-accent-text ring-accent/20',
};

const DOTS: Record<Tone, string> = {
  neutral: 'bg-fg-3',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  accent: 'bg-accent',
};

export function Badge({
  tone = 'neutral',
  children,
  dot,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset',
        TONES[tone],
        className,
      )}
    >
      {dot && <span className={cn('size-1.5 rounded-full', DOTS[tone])} aria-hidden />}
      {children}
    </span>
  );
}

/** Status pill: label + tone come from lib/status so every module reads the same. */
export function StatusBadge({ value, className }: { value: string; className?: string }) {
  const { label, tone } = statusMeta(value);
  return (
    <Badge tone={tone} dot className={className}>
      {label}
    </Badge>
  );
}

export function Card({ className, ...props }: ComponentProps<'section'>) {
  return (
    <section
      className={cn('bg-surface border-border shadow-card rounded-xl border', className)}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('flex items-start justify-between gap-4 px-5 pt-4 pb-3', className)}>
      <div className="min-w-0">
        <h2 className="text-fg text-[15px] font-semibold">{title}</h2>
        {description && <p className="text-fg-2 mt-0.5 text-[13px]">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </header>
  );
}

const AVATAR_COLOURS = [
  'bg-[#e0e7ff] text-[#3730a3]',
  'bg-[#dcfce7] text-[#166534]',
  'bg-[#fef3c7] text-[#92400e]',
  'bg-[#fce7f3] text-[#9d174d]',
  'bg-[#e0f2fe] text-[#075985]',
  'bg-[#ede9fe] text-[#5b21b6]',
];

export function Avatar({
  name,
  size = 'md',
  className,
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const colour =
    AVATAR_COLOURS[
      [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % AVATAR_COLOURS.length
    ];
  return (
    <span
      aria-hidden
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full font-semibold',
        colour,
        size === 'sm'
          ? 'size-6 text-[10px]'
          : size === 'md'
            ? 'size-8 text-xs'
            : size === 'lg'
              ? 'size-10 text-sm'
              : 'size-16 text-xl',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function Thumb({
  src,
  alt,
  size = 40,
  className,
}: {
  src: string;
  alt: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'bg-surface-2 ring-border relative inline-block shrink-0 overflow-hidden rounded-md ring-1',
        className,
      )}
      style={{ width: size, height: size }}
    >
      {/^(https?:\/\/|\/)/.test(src) && (
        <Image src={src} alt={alt} fill sizes={`${size}px`} className="object-cover" />
      )}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}
    >
      {icon && (
        <div className="bg-surface-2 text-fg-3 ring-border mb-4 grid size-11 place-items-center rounded-full ring-1 [&_svg]:size-5">
          {icon}
        </div>
      )}
      <p className="text-fg text-sm font-semibold">{title}</p>
      {description && <p className="text-fg-2 mt-1 max-w-sm text-[13px]">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('bg-surface-2 animate-pulse rounded-md', className)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="bg-surface-2 text-fg-2 ring-border inline-flex h-5 min-w-5 items-center justify-center rounded px-1 font-sans text-[11px] font-medium ring-1">
      {children}
    </kbd>
  );
}

/** Two-column definition list used on detail pages. */
export function DescriptionList({
  items,
  columns = 2,
}: {
  items: { label: string; value: ReactNode; wide?: boolean }[];
  columns?: 1 | 2 | 3;
}) {
  return (
    <dl
      className={cn(
        'grid gap-x-6 gap-y-4',
        columns === 1 ? 'grid-cols-1' : columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3',
      )}
    >
      {items.map((item) => (
        <div key={item.label} className={cn('min-w-0', item.wide && 'sm:col-span-full')}>
          <dt className="text-fg-3 text-xs font-medium">{item.label}</dt>
          <dd className="text-fg mt-1 text-sm break-words">
            {item.value === '' || item.value === null || item.value === undefined ? (
              <span className="text-fg-3">—</span>
            ) : (
              item.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Meter: a ratio against a limit. Track is a lighter step of the fill. */
export function Meter({
  value,
  max,
  tone = 'accent',
  label,
  className,
  inline,
}: {
  value: number;
  max: number;
  tone?: 'accent' | 'warning' | 'danger' | 'success';
  label: string;
  className?: string;
  inline?: boolean;
}) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  const fills = {
    accent: 'bg-accent',
    warning: 'bg-warning',
    danger: 'bg-danger',
    success: 'bg-success',
  } as const;
  const tracks = {
    accent: 'bg-accent-soft',
    warning: 'bg-warning-soft',
    danger: 'bg-danger-soft',
    success: 'bg-success-soft',
  } as const;
  if (inline) {
    return (
      <div className={cn('flex items-center gap-2.5', className)}>
        <Meter value={value} max={max} tone={tone} label={label} className="flex-1" />
        <span className="text-fg-2 tabular shrink-0 text-xs">{label}</span>
      </div>
    );
  }
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn('h-1.5 w-full overflow-hidden rounded-full', tracks[tone], className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-500', fills[tone])}
        style={{ width: `${ratio * 100}%` }}
      />
    </div>
  );
}

export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center gap-1 text-sm', className)}
      aria-label={`${rating} out of 5`}
    >
      <span className="text-[#d28e05]" aria-hidden>
        {'★'.repeat(Math.round(rating))}
        <span className="text-surface-3">{'★'.repeat(5 - Math.round(rating))}</span>
      </span>
    </span>
  );
}
