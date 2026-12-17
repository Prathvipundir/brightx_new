'use client';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useAdmin } from '@/lib/store';
import { cn } from '@/lib/utils';
import { Button, IconButton } from './button';

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);
}

function useBodyLock(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);
}

function Portal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  useEscape(open, onClose);
  useBodyLock(open);
  const titleId = useId();
  if (!open) return null;
  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6">
        <div
          className="bg-overlay animate-fade-in absolute inset-0"
          onClick={onClose}
          aria-hidden
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className={cn(
            'bg-surface border-border shadow-pop animate-pop-in relative flex max-h-[92vh] w-full flex-col rounded-t-2xl border sm:rounded-2xl',
            size === 'sm'
              ? 'sm:max-w-md'
              : size === 'md'
                ? 'sm:max-w-lg'
                : size === 'lg'
                  ? 'sm:max-w-2xl'
                  : 'sm:max-w-4xl',
          )}
        >
          <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
            <div>
              <h2 id={titleId} className="text-fg text-base font-semibold">
                {title}
              </h2>
              {description && <p className="text-fg-2 mt-1 text-[13px]">{description}</p>}
            </div>
            <IconButton label="Close" size="sm" onClick={onClose} className="-mt-1 -mr-1">
              <X />
            </IconButton>
          </header>
          {children && <div className="scrollbar-thin overflow-y-auto px-5 pb-5">{children}</div>}
          {footer && (
            <footer className="border-border bg-surface-2/50 flex justify-end gap-2 rounded-b-2xl border-t px-5 py-3">
              {footer}
            </footer>
          )}
        </div>
      </div>
    </Portal>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  side = 'right',
  width = 'max-w-md',
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  side?: 'left' | 'right';
  width?: string;
}) {
  useEscape(open, onClose);
  useBodyLock(open);
  if (!open) return null;
  return (
    <Portal>
      <div className="fixed inset-0 z-50">
        <div
          className="bg-overlay animate-fade-in absolute inset-0"
          onClick={onClose}
          aria-hidden
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={typeof title === 'string' ? title : 'Panel'}
          className={cn(
            'bg-surface border-border shadow-pop absolute inset-y-0 flex w-full flex-col',
            width,
            side === 'right'
              ? 'animate-slide-in right-0 border-l'
              : 'animate-slide-in-left left-0 border-r',
          )}
        >
          {title && (
            <header className="border-border flex min-h-14 shrink-0 items-center justify-between gap-3 border-b px-5 py-3">
              <div className="min-w-0">
                <h2 className="text-fg text-[15px] font-semibold">{title}</h2>
                {description && <p className="text-fg-3 mt-0.5 text-xs">{description}</p>}
              </div>
              <IconButton label="Close" size="sm" onClick={onClose}>
                <X />
              </IconButton>
            </header>
          )}
          <div className="flex-1 scrollbar-thin overflow-y-auto">{children}</div>
          {footer && (
            <footer className="border-border flex justify-end gap-2 border-t px-5 py-3">
              {footer}
            </footer>
          )}
        </div>
      </div>
    </Portal>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'danger',
  children,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  children?: ReactNode;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={
        <span className="flex items-center gap-2">
          {tone === 'danger' && <AlertTriangle className="text-danger size-4" />}
          {title}
        </span>
      }
      description={description}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}

/* ------------------------------------------------------------------------ */
/* Popover + menu (fixed-positioned so tables with overflow never clip them) */
/* ------------------------------------------------------------------------ */

export function Popover({
  trigger,
  children,
  align = 'end',
  width = 'w-56',
  open: controlledOpen,
  onOpenChange,
}: {
  trigger: (props: {
    onClick: () => void;
    'aria-expanded': boolean;
    ref: (node: HTMLElement | null) => void;
  }) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: 'start' | 'end';
  width?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [uncontrolled, setUncontrolled] = useState(false);
  const open = controlledOpen ?? uncontrolled;
  const setOpen = useCallback(
    (value: boolean) => (onOpenChange ? onOpenChange(value) : setUncontrolled(value)),
    [onOpenChange],
  );
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{
    top: number;
    left?: number;
    right?: number;
    maxHeight: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (!open || !anchor) return;
    // The panel is already in the DOM (hidden) when this runs, so it can be measured.
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const height = panel.current?.offsetHeight ?? 0;
      const below = window.innerHeight - rect.bottom - 14;
      const flip = height > below && rect.top > below;
      const horizontal =
        align === 'end' ? { right: window.innerWidth - rect.right } : { left: rect.left };
      setPosition(
        flip
          ? {
              top: Math.max(8, rect.top - 6 - Math.min(height, rect.top - 14)),
              maxHeight: rect.top - 14,
              ...horizontal,
            }
          : { top: rect.bottom + 6, maxHeight: below, ...horizontal },
      );
    };
    place();
    const close = () => setOpen(false);
    // Scrolling the page moves the anchor, so close; scrolling inside the panel is fine.
    const onScroll = (event: Event) => {
      if (panel.current && event.target instanceof Node && panel.current.contains(event.target))
        return;
      setOpen(false);
    };
    window.addEventListener('resize', close);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, align, setOpen, anchor]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || anchor?.contains(target)) return;
      setOpen(false);
    };
    const key = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', key);
    };
  }, [open, setOpen, anchor]);

  const close = () => setOpen(false);
  return (
    <>
      {trigger({
        onClick: () => setOpen(!open),
        'aria-expanded': open,
        ref: setAnchor,
      })}
      {open && (
        <Portal>
          <div
            ref={panel}
            style={
              position
                ? {
                    top: position.top,
                    left: position.left,
                    right: position.right,
                    maxHeight: position.maxHeight,
                  }
                : { visibility: 'hidden' }
            }
            className={cn(
              'bg-surface border-border shadow-pop animate-pop-in fixed z-[60] scrollbar-thin overflow-y-auto rounded-xl border p-1',
              width,
            )}
          >
            {typeof children === 'function' ? children(close) : children}
          </div>
        </Portal>
      )}
    </>
  );
}

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect?: () => void;
  href?: string;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
  hint?: string;
}

export function Menu({
  trigger,
  items,
  align = 'end',
  width = 'w-52',
  header,
}: {
  trigger: Parameters<typeof Popover>[0]['trigger'];
  items: MenuItem[];
  align?: 'start' | 'end';
  width?: string;
  header?: ReactNode;
}) {
  return (
    <Popover trigger={trigger} align={align} width={width}>
      {(close) => (
        <div role="menu">
          {header}
          {items.map((item) => {
            const className = cn(
              'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors [&_svg]:size-4 [&_svg]:shrink-0',
              item.danger
                ? 'text-danger hover:bg-danger-soft'
                : 'text-fg hover:bg-surface-2 [&_svg]:text-fg-3',
              item.disabled && 'pointer-events-none opacity-40',
            );
            const content = (
              <>
                {item.icon}
                <span className="flex-1">{item.label}</span>
                {item.hint && <span className="text-fg-3 text-xs">{item.hint}</span>}
              </>
            );
            return (
              <div key={item.label}>
                {item.separatorBefore && <div className="bg-border mx-1 my-1 h-px" />}
                {item.href ? (
                  <Link role="menuitem" href={item.href} className={className} onClick={close}>
                    {content}
                  </Link>
                ) : (
                  <button
                    role="menuitem"
                    type="button"
                    className={className}
                    onClick={(event) => {
                      event.stopPropagation();
                      close();
                      item.onSelect?.();
                    }}
                  >
                    {content}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Popover>
  );
}

/* ------------------------------------------------------------------------ */
/* Tabs                                                                      */
/* ------------------------------------------------------------------------ */

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { id: T; label: ReactNode; count?: number; href?: string }[];
  value: T;
  onChange?: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn('border-border flex scrollbar-thin gap-1 overflow-x-auto border-b', className)}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        const classes = cn(
          '-mb-px flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-[13px] font-medium whitespace-nowrap transition-colors',
          active ? 'border-accent text-fg' : 'text-fg-2 hover:text-fg border-transparent',
        );
        const inner = (
          <>
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={cn(
                  'tabular rounded-full px-1.5 text-[11px]',
                  active ? 'bg-accent-soft text-accent-text' : 'bg-surface-2 text-fg-3',
                )}
              >
                {tab.count.toLocaleString('en-IN')}
              </span>
            )}
          </>
        );
        return tab.href ? (
          <Link key={tab.id} href={tab.href} role="tab" aria-selected={active} className={classes}>
            {inner}
          </Link>
        ) : (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={classes}
            onClick={() => onChange?.(tab.id)}
          >
            {inner}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Toasts                                                                    */
/* ------------------------------------------------------------------------ */

export function Toaster() {
  const toasts = useAdmin((state) => state.toasts);
  const dismiss = useAdmin((state) => state.dismissToast);
  return (
    <div
      className="pointer-events-none fixed right-4 bottom-4 z-[70] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon = toast.tone === 'error' ? XCircle : toast.tone === 'info' ? Info : CheckCircle2;
        return (
          <div
            key={toast.id}
            className="bg-surface border-border shadow-pop animate-pop-in pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5"
          >
            <Icon
              className={cn(
                'mt-0.5 size-4 shrink-0',
                toast.tone === 'error'
                  ? 'text-danger'
                  : toast.tone === 'info'
                    ? 'text-info'
                    : 'text-success',
              )}
            />
            <div className="min-w-0 flex-1">
              <p className="text-fg text-[13px] font-medium">{toast.title}</p>
              {toast.description && <p className="text-fg-2 mt-0.5 text-xs">{toast.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss"
              className="text-fg-3 hover:text-fg"
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
