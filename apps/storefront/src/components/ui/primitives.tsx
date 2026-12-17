import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { ChevronRight, Star } from 'lucide-react';
import { cn, discountPercent, formatINR } from '@/lib/utils';
import type { ProductBadge } from '@/lib/types';

export function Container({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('max-w-page mx-auto w-full px-5 sm:px-8 lg:px-12', className)} {...props} />
  );
}

export function Eyebrow({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p className={cn('text-eyebrow text-muted font-medium uppercase', className)} {...props} />
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  align = 'left',
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  align?: 'left' | 'center';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'mb-10 flex flex-col gap-6 md:mb-14',
        align === 'center'
          ? 'items-center text-center'
          : 'md:flex-row md:items-end md:justify-between',
        className,
      )}
    >
      <div className={cn('max-w-2xl', align === 'center' && 'mx-auto')}>
        {eyebrow && <Eyebrow className="mb-4">{eyebrow}</Eyebrow>}
        <h2 className="font-display text-display-md text-balance">{title}</h2>
        {description && <p className="text-muted mt-4 text-[15px] leading-7">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  children,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('pt-8 pb-10 md:pt-12 md:pb-14', className)}>
      {children}
      {eyebrow && <Eyebrow className="mt-6 mb-4">{eyebrow}</Eyebrow>}
      <h1 className="font-display text-display-lg text-balance">{title}</h1>
      {description && (
        <p className="text-muted mt-5 max-w-2xl text-[15px] leading-7">{description}</p>
      )}
    </header>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="text-muted flex flex-wrap items-center gap-1.5 text-xs">
        <li>
          <Link href="/" className="hover:text-ink transition-colors">
            Home
          </Link>
        </li>
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-1.5">
            <ChevronRight className="text-subtle size-3" aria-hidden />
            {item.href ? (
              <Link href={item.href} className="hover:text-ink transition-colors">
                {item.label}
              </Link>
            ) : (
              <span className="text-ink" aria-current="page">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Rating({
  value,
  count,
  size = 'sm',
  className,
}: {
  value: number;
  count?: number;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const icon = size === 'sm' ? 'size-3' : 'size-4';
  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <div className="relative flex" aria-label={`Rated ${value.toFixed(1)} out of 5`} role="img">
        <div className="text-line-strong flex">
          {Array.from({ length: 5 }, (_, index) => (
            <Star key={index} className={cn(icon, 'fill-current')} strokeWidth={0} aria-hidden />
          ))}
        </div>
        <div
          className="text-gold absolute inset-0 flex overflow-hidden"
          style={{ width: `${(value / 5) * 100}%` }}
        >
          {Array.from({ length: 5 }, (_, index) => (
            <Star
              key={index}
              className={cn(icon, 'shrink-0 fill-current')}
              strokeWidth={0}
              aria-hidden
            />
          ))}
        </div>
      </div>
      <span className={cn('text-muted', size === 'sm' ? 'text-xs' : 'text-sm')}>
        {value.toFixed(1)}
        {count !== undefined && (
          <span className="text-subtle"> ({count.toLocaleString('en-IN')})</span>
        )}
      </span>
    </div>
  );
}

export function Price({
  price,
  mrp,
  size = 'sm',
  className,
}: {
  price: number;
  mrp: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const off = discountPercent(mrp, price);
  return (
    <div className={cn('flex flex-wrap items-baseline gap-x-2 gap-y-0.5', className)}>
      <span
        className={cn(
          'text-ink font-medium',
          size === 'sm' && 'text-sm',
          size === 'md' && 'text-base',
          size === 'lg' && 'text-2xl',
        )}
      >
        {formatINR(price)}
      </span>
      {off > 0 && (
        <>
          <span className={cn('text-subtle line-through', size === 'lg' ? 'text-base' : 'text-xs')}>
            <span className="sr-only">MRP </span>
            {formatINR(mrp)}
          </span>
          <span className={cn('text-sale font-medium', size === 'lg' ? 'text-base' : 'text-xs')}>
            {off}% off
          </span>
        </>
      )}
    </div>
  );
}

const badgeTones: Record<ProductBadge | 'Sale' | 'Sold out', string> = {
  New: 'bg-paper text-ink',
  Bestseller: 'bg-ink text-ivory',
  Limited: 'bg-clay text-ivory',
  Exclusive: 'bg-moss text-ivory',
  Conscious: 'bg-moss-soft text-moss',
  Sale: 'bg-sale text-ivory',
  'Sold out': 'bg-paper/90 text-muted',
};

export function Badge({ children, className }: { children: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center px-2.5 text-[10px] font-semibold tracking-[0.14em] uppercase',
        badgeTones[children as keyof typeof badgeTones] ?? badgeTones.New,
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Pill({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'clay' | 'gold';
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    neutral: 'bg-sand text-ink-soft',
    success: 'bg-success-soft text-success',
    warning: 'bg-warning-soft text-warning',
    danger: 'bg-danger-soft text-danger',
    clay: 'bg-clay-soft text-clay-dark',
    gold: 'bg-gold-soft text-[#7a5f2e]',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium',
        tones[tone],
        className,
      )}
    >
      {children}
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
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-20 text-center', className)}>
      <div className="bg-sand text-ink-soft mb-6 grid size-16 place-items-center rounded-full">
        {icon}
      </div>
      <h2 className="font-display text-3xl">{title}</h2>
      <p className="text-muted mt-3 max-w-sm text-sm leading-6">{description}</p>
      {action && <div className="mt-8">{action}</div>}
    </div>
  );
}

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('bg-paper ring-line p-6 ring-1 md:p-8', className)} {...props} />;
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn('border-line', className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden />;
}
