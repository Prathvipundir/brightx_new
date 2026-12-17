'use client';

import Image, { type ImageProps } from 'next/image';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CircleCheck, CircleAlert, Minus, Plus, X } from 'lucide-react';
import { useShop } from '@/lib/store';
import { cn } from '@/lib/utils';

/** Fades content up when it scrolls into view. */
export function Reveal({
  children,
  delay = 0,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: 'div' | 'section' | 'li' | 'article';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as never}
      className={cn('reveal', className)}
      data-visible={visible}
      style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}
    >
      {children}
    </Tag>
  );
}

/** next/image with a shimmer placeholder and a soft fade-in once loaded. */
export function FadeImage({ className, alt, ...props }: ImageProps) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      {!loaded && <span className="skeleton absolute inset-0" aria-hidden />}
      <Image
        alt={alt}
        className={cn(
          'ease-premium transition-opacity duration-700',
          loaded ? 'opacity-100' : 'opacity-0',
          className,
        )}
        onLoad={() => setLoaded(true)}
        {...props}
      />
    </>
  );
}

export function QuantityStepper({
  value,
  onChange,
  min = 1,
  max = 10,
  size = 'md',
  label = 'Quantity',
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  size?: 'sm' | 'md';
  label?: string;
}) {
  const button =
    'grid h-full place-items-center text-ink-soft transition-colors hover:text-ink disabled:text-line-strong disabled:cursor-not-allowed';
  return (
    <div
      className={cn(
        'bg-paper ring-line inline-flex items-center ring-1',
        size === 'sm' ? 'h-9' : 'h-12',
      )}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        className={cn(button, size === 'sm' ? 'w-8' : 'w-11')}
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label="Decrease quantity"
      >
        <Minus className="size-3.5" />
      </button>
      <span
        className={cn('text-center text-sm tabular-nums', size === 'sm' ? 'w-6' : 'w-8')}
        aria-live="polite"
      >
        {value}
      </span>
      <button
        type="button"
        className={cn(button, size === 'sm' ? 'w-8' : 'w-11')}
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label="Increase quantity"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

export function Accordion({
  items,
  defaultOpen,
  className,
}: {
  items: { id: string; title: ReactNode; content: ReactNode }[];
  defaultOpen?: string;
  className?: string;
}) {
  const [open, setOpen] = useState<string | null>(defaultOpen ?? null);
  const baseId = useId();
  return (
    <div className={cn('divide-line border-line divide-y border-y', className)}>
      {items.map((item) => {
        const isOpen = open === item.id;
        return (
          <div key={item.id}>
            <h3>
              <button
                type="button"
                className="text-ink hover:text-clay flex w-full items-center justify-between gap-6 py-5 text-left text-[15px] transition-colors"
                aria-expanded={isOpen}
                aria-controls={`${baseId}-${item.id}`}
                onClick={() => setOpen(isOpen ? null : item.id)}
              >
                <span>{item.title}</span>
                <span className="relative size-3.5 shrink-0" aria-hidden>
                  <span className="absolute top-1/2 left-0 h-px w-full bg-current" />
                  <span
                    className={cn(
                      'ease-premium absolute top-0 left-1/2 h-full w-px bg-current transition-transform duration-300',
                      isOpen && 'scale-y-0',
                    )}
                  />
                </span>
              </button>
            </h3>
            <div
              id={`${baseId}-${item.id}`}
              className={cn(
                'ease-premium grid transition-[grid-template-rows] duration-500',
                isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
              )}
            >
              <div className="overflow-hidden">
                <div className="text-muted pb-6 text-sm leading-7">{item.content}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Tabs({
  tabs,
  className,
}: {
  tabs: { id: string; label: ReactNode; content: ReactNode }[];
  className?: string;
}) {
  const [active, setActive] = useState(tabs[0]?.id);
  const baseId = useId();
  const root = useRef<HTMLDivElement>(null);
  const tabIds = tabs.map((tab) => tab.id).join('|');

  // Activate a tab from the URL hash (e.g. #reviews) and scroll to it.
  useEffect(() => {
    const sync = () => {
      const id = window.location.hash.slice(1);
      if (!tabIds.split('|').includes(id)) return;
      setActive(id);
      root.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [tabIds]);

  return (
    <div ref={root} className={cn('scroll-mt-28', className)}>
      <div
        role="tablist"
        className="border-line flex scrollbar-none gap-8 overflow-x-auto border-b"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${baseId}-tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls={`${baseId}-panel-${tab.id}`}
            onClick={() => setActive(tab.id)}
            className={cn(
              'relative shrink-0 pb-4 text-[13px] tracking-[0.12em] uppercase transition-colors',
              active === tab.id ? 'text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {tab.label}
            <span
              className={cn(
                'bg-ink ease-premium absolute inset-x-0 -bottom-px h-px origin-left transition-transform duration-500',
                active === tab.id ? 'scale-x-100' : 'scale-x-0',
              )}
            />
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${baseId}-panel-${tab.id}`}
          aria-labelledby={`${baseId}-tab-${tab.id}`}
          hidden={active !== tab.id}
          className="animate-fade-in pt-8"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}

/** Locks page scroll and closes on Escape while an overlay is open. */
export function useOverlay(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
}

export function Modal({
  open,
  onClose,
  title,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  useOverlay(open, onClose);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6"
      role="dialog"
      aria-modal
      aria-label={title}
    >
      <button
        type="button"
        className="animate-fade-in bg-ink/40 absolute inset-0 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Close dialog"
      />
      <div
        className={cn(
          'animate-fade-up bg-ivory shadow-lift relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl p-6 sm:max-w-lg sm:rounded-[var(--radius-card)] md:p-8',
          className,
        )}
      >
        <div className="mb-6 flex items-start justify-between gap-6">
          <h2 className="font-display text-2xl">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-muted hover:text-ink -mt-1 -mr-2 p-2"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Toaster() {
  const toasts = useShop((state) => state.toasts);
  const dismiss = useShop((state) => state.dismissToast);
  return (
    <div
      className="pointer-events-none fixed inset-x-4 bottom-4 z-[80] flex flex-col items-center gap-3 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="animate-fade-up bg-ink text-ivory shadow-lift pointer-events-auto flex w-full max-w-sm items-center gap-4 p-4 pr-3"
          role="status"
        >
          {toast.image ? (
            <div className="bg-ink-soft relative h-14 w-11 shrink-0 overflow-hidden">
              <Image src={toast.image} alt="" fill sizes="44px" className="object-cover" />
            </div>
          ) : toast.tone === 'error' ? (
            <CircleAlert className="text-clay-soft size-5 shrink-0" />
          ) : (
            <CircleCheck className="text-gold size-5 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{toast.title}</p>
            {toast.description && (
              <p className="text-ivory/70 mt-0.5 truncate text-xs">{toast.description}</p>
            )}
          </div>
          {toast.action && (
            <Link
              href={toast.action.href}
              onClick={() => dismiss(toast.id)}
              className="shrink-0 text-xs tracking-[0.14em] uppercase underline underline-offset-4"
            >
              {toast.action.label}
            </Link>
          )}
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            className="text-ivory/60 hover:text-ivory shrink-0 p-1"
            aria-label="Dismiss"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Rehydrates the persisted session after mount (so SSR and the first client
 * render match), then restores the sign-in, bag and wishlist from the API.
 */
export function StoreHydrator() {
  useEffect(() => {
    void Promise.resolve(useShop.persist.rehydrate()).then(() => useShop.getState().init());
  }, []);
  return null;
}

export function useHydrated(): boolean {
  return useShop((state) => state.hydrated);
}
