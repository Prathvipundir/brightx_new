import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'link' | 'clay';
type Size = 'sm' | 'md' | 'lg' | 'icon';

const base =
  'group/button relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-all duration-300 ease-premium disabled:pointer-events-none disabled:opacity-45';

const variants: Record<Variant, string> = {
  primary: 'bg-forest text-ivory shadow-soft hover:bg-forest-dark active:scale-[0.98]',
  clay: 'bg-mint text-forest-dark hover:bg-mint/80 active:scale-[0.98]',
  secondary: 'bg-paper text-ink ring-1 ring-line hover:ring-forest active:scale-[0.98]',
  outline: 'text-forest ring-1 ring-forest/40 hover:bg-forest hover:text-ivory hover:ring-forest active:scale-[0.98]',
  ghost: 'text-ink hover:bg-sand',
  link: 'text-forest underline decoration-forest/30 underline-offset-[6px] hover:decoration-forest',
};

const sizes: Record<Size, string> = {
  sm: 'h-9 px-4 text-[13px]',
  md: 'h-11 px-6 text-sm',
  lg: 'h-13 px-8 text-[15px]',
  icon: 'size-10',
};

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  className,
}: { variant?: Variant; size?: Size; className?: string } = {}): string {
  return cn(base, variants[variant], variant !== 'link' && sizes[size], className);
}

interface ButtonProps extends ComponentProps<'button'> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant,
  size,
  loading,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses({ variant, size, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

interface ButtonLinkProps extends ComponentProps<typeof Link> {
  variant?: Variant;
  size?: Size;
}

export function ButtonLink({ variant, size, className, ...props }: ButtonLinkProps) {
  return <Link className={buttonClasses({ variant, size, className })} {...props} />;
}

/** Underlined text link with an animated underline. */
export function TextLink({ className, children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        'group/link text-ink inline-flex items-center gap-1.5 text-[13px] font-medium tracking-[0.12em] uppercase',
        className,
      )}
      {...props}
    >
      <span className="ease-premium bg-[linear-gradient(currentColor,currentColor)] bg-[length:100%_1px] bg-left-bottom bg-no-repeat pb-1 transition-[background-size] duration-500 group-hover/link:bg-[length:0%_1px] group-hover/link:bg-right-bottom">
        {children}
      </span>
    </Link>
  );
}
