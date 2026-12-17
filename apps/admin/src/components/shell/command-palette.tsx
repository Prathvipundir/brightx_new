'use client';

import { CornerDownLeft, FileText, Plus, Search, ShoppingBag, Package, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Kbd } from '@/components/ui/display';
import { NAV, RESOURCES } from '@/lib/resources';
import { useAdmin } from '@/lib/store';
import { cn, formatMoney } from '@/lib/utils';

interface Result {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  href: string;
}

/** ⌘K palette: jump to pages, records and create actions. */
export function CommandPalette() {
  const open = useAdmin((state) => state.commandOpen);
  const setOpen = useAdmin((state) => state.setCommandOpen);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(!useAdmin.getState().commandOpen);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setOpen]);

  if (!open) return null;
  return createPortal(<Palette onClose={() => setOpen(false)} />, document.body);
}

function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const db = useAdmin((state) => state.db);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  const results = useMemo<Result[]>(() => {
    const q = query.trim().toLowerCase();
    const pages: Result[] = NAV.flatMap((g) =>
      g.items.map((item) => ({
        id: `page-${item.href}`,
        group: 'Pages',
        label: item.label,
        hint: g.label,
        icon: <item.icon className="size-4" />,
        href: item.href,
      })),
    );
    const creates: Result[] = Object.values(RESOURCES)
      .filter((r) => r.form && r.canCreate !== false)
      .map((r) => ({
        id: `new-${r.key}`,
        group: 'Create',
        label: `New ${r.singular}`,
        hint: r.plural,
        icon: <Plus className="size-4" />,
        href: `/${r.key}/new`,
      }));
    if (!q)
      return [
        ...pages.slice(0, 8),
        ...creates.filter((c) =>
          ['new-products', 'new-orders', 'new-coupons', 'new-customers'].includes(c.id),
        ),
      ];
    const match = (text: string) => text.toLowerCase().includes(q);
    const customers = new Map(db.customers.map((c) => [c.id, c]));
    const out: Result[] = [
      ...pages.filter((p) => match(`${p.label} ${p.hint}`)),
      ...db.orders
        .filter((o) => match(o.id) || match(customers.get(o.customerId)?.name ?? ''))
        .slice(0, 5)
        .map((o) => ({
          id: o.id,
          group: 'Orders',
          label: o.id,
          hint: `${customers.get(o.customerId)?.name} · ${formatMoney(o.total)}`,
          icon: <ShoppingBag className="size-4" />,
          href: `/orders/${o.id}`,
        })),
      ...db.customers
        .filter((c) => match(`${c.name} ${c.email} ${c.phone}`))
        .slice(0, 5)
        .map((c) => ({
          id: c.id,
          group: 'Customers',
          label: c.name,
          hint: c.email,
          icon: <User className="size-4" />,
          href: `/customers/${c.id}`,
        })),
      ...db.products
        .filter((p) => match(`${p.name} ${p.sku}`))
        .slice(0, 5)
        .map((p) => ({
          id: p.id,
          group: 'Products',
          label: p.name,
          hint: p.sku,
          icon: <Package className="size-4" />,
          href: `/products/${p.id}`,
        })),
      ...db.cms
        .filter((p) => match(p.title))
        .slice(0, 3)
        .map((p) => ({
          id: p.id,
          group: 'Website pages',
          label: p.title,
          hint: `/${p.slug}`,
          icon: <FileText className="size-4" />,
          href: `/cms/${p.id}`,
        })),
      ...creates.filter((c) => match(c.label)),
    ];
    return out;
  }, [query, db]);

  const [lastQuery, setLastQuery] = useState(query);
  if (lastQuery !== query) {
    setLastQuery(query);
    setActive(0);
  }

  const go = (result: Result | undefined) => {
    if (!result) return;
    router.push(result.href);
    onClose();
  };

  useEffect(() => {
    list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  let lastGroup = '';
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center p-4 pt-[12vh]">
      <div className="bg-overlay animate-fade-in absolute inset-0" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search and commands"
        className="bg-surface border-border shadow-pop animate-pop-in relative w-full max-w-xl overflow-hidden rounded-2xl border"
      >
        <div className="border-border flex items-center gap-3 border-b px-4">
          <Search className="text-fg-3 size-4 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((a) => Math.min(results.length - 1, a + 1));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                go(results[active]);
              } else if (event.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="Search orders, customers, products, pages…"
            className="text-fg placeholder:text-fg-3 h-13 flex-1 bg-transparent text-[15px] outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-results"
            aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
          />
          <Kbd>Esc</Kbd>
        </div>
        <ul
          ref={list}
          id="command-results"
          role="listbox"
          className="max-h-[min(60vh,420px)] scrollbar-thin overflow-y-auto p-2"
        >
          {results.length === 0 && (
            <li className="text-fg-3 px-3 py-8 text-center text-sm">No results for “{query}”.</li>
          )}
          {results.map((result, index) => {
            const header = result.group !== lastGroup ? result.group : null;
            lastGroup = result.group;
            return (
              <li key={result.id + index} role="presentation">
                {header && (
                  <p className="text-fg-3 px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider uppercase">
                    {header}
                  </p>
                )}
                <button
                  id={`cmd-${result.id}`}
                  role="option"
                  aria-selected={index === active}
                  data-active={index === active}
                  type="button"
                  onMouseMove={() => setActive(index)}
                  onClick={() => go(result)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px]',
                    index === active ? 'bg-accent-soft text-fg' : 'text-fg-2',
                  )}
                >
                  <span className={index === active ? 'text-accent-text' : 'text-fg-3'}>
                    {result.icon}
                  </span>
                  <span className="text-fg flex-1 truncate font-medium">{result.label}</span>
                  {result.hint && (
                    <span className="text-fg-3 max-w-56 truncate text-xs">{result.hint}</span>
                  )}
                  {index === active && <CornerDownLeft className="text-fg-3 size-3.5" />}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="border-border text-fg-3 flex items-center gap-4 border-t px-4 py-2 text-[11px]">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> to move
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd> to open
          </span>
        </div>
      </div>
    </div>
  );
}
