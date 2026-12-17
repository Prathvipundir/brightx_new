'use client';

import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo } from 'react';
import type { Paged } from '@/lib/api/client';
import { useApi, type DashboardReport } from '@/lib/api/reports';
import { NAV, type NavItem } from '@/lib/resources';
import { useAdmin } from '@/lib/store';
import { cn } from '@/lib/utils';

export function useNavBadges() {
  const pathname = usePathname();
  // Refreshed on navigation, so counts follow the work being done.
  const report = useApi<DashboardReport>('/reports/dashboard', {}, pathname);
  const reviews = useApi<Paged<unknown>>('/reviews', { status: 'PENDING', pageSize: 1 }, pathname);
  const integrations = useAdmin((state) => state.db.integrations);
  const queues = report.data?.queues;
  const pendingReviews = reviews.data?.meta.totalItems;
  return useMemo(
    () =>
      ({
        orders: queues?.toShip ?? 0,
        returns: queues?.openReturns ?? 0,
        reviews: pendingReviews ?? 0,
        stock: queues?.lowStockVariants ?? 0,
        integrations: integrations.filter((i) => i.status === 'error').length,
      }) satisfies Record<NonNullable<NavItem['badge']>, number>,
    [queues, pendingReviews, integrations],
  );
}

export function isActive(pathname: string, item: NavItem) {
  if (item.href === '/') return pathname === '/';
  return [item.href, ...(item.match ?? [])].some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="BrightX admin home">
      <span className="bg-accent text-on-accent flex size-8 shrink-0 items-center justify-center rounded-lg text-[15px] font-bold tracking-tight">
        B
      </span>
      {!collapsed && (
        <span className="leading-none">
          <span className="block text-[17px] font-semibold tracking-tight">
            <span className="text-accent-text">Bright</span>
            <span className="text-fg-2">X</span>
          </span>
          <span className="text-fg-3 mt-0.5 block text-[10px] font-medium tracking-wide uppercase">
            Store admin
          </span>
        </span>
      )}
    </Link>
  );
}

export function NavList({
  collapsed,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const badges = useNavBadges();
  return (
    <nav aria-label="Main" className="space-y-5">
      {NAV.map((group) => (
        <div key={group.label}>
          {collapsed ? (
            <div className="bg-border mx-3 mb-2 h-px first:hidden" aria-hidden />
          ) : (
            <p className="text-fg-3 mb-1 px-3 text-[11px] font-semibold tracking-wider uppercase">
              {group.label}
            </p>
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item);
              const count = item.badge ? badges[item.badge] : 0;
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    title={collapsed ? `${item.label}${count ? ` (${count})` : ''}` : undefined}
                    className={cn(
                      'relative flex h-8 items-center gap-2.5 rounded-lg text-[13px] font-medium transition-colors',
                      collapsed ? 'justify-center px-0' : 'px-3',
                      active
                        ? 'bg-accent-soft text-accent-text'
                        : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
                    )}
                  >
                    <Icon
                      className={cn('size-4 shrink-0', active ? 'text-accent-text' : 'text-fg-3')}
                    />
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                    {count > 0 &&
                      (collapsed ? (
                        <span
                          className={cn(
                            'absolute top-1 right-1.5 size-1.5 rounded-full',
                            item.badge === 'integrations' ? 'bg-danger' : 'bg-accent',
                          )}
                          aria-hidden
                        />
                      ) : (
                        <span
                          className={cn(
                            'tabular rounded-full px-1.5 text-[11px] leading-[18px]',
                            item.badge === 'integrations'
                              ? 'bg-danger-soft text-danger'
                              : active
                                ? 'bg-accent text-on-accent'
                                : 'bg-surface-3 text-fg-2',
                          )}
                        >
                          {count > 99 ? '99+' : count}
                        </span>
                      ))}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar() {
  const collapsed = useAdmin((state) => state.sidebarCollapsed);
  const toggle = useAdmin((state) => state.toggleSidebar);
  return (
    <aside
      className={cn(
        'bg-surface border-border sticky top-0 hidden h-dvh shrink-0 flex-col border-r transition-[width] duration-200 lg:flex',
        collapsed ? 'w-16' : 'w-60',
      )}
    >
      <div className={cn('flex h-14 shrink-0 items-center', collapsed ? 'justify-center' : 'px-4')}>
        <Logo collapsed={collapsed} />
      </div>
      <div className="flex-1 scrollbar-thin overflow-y-auto px-2.5 py-3">
        <NavList collapsed={collapsed} />
      </div>
      <div
        className={cn(
          'border-border flex shrink-0 items-center gap-1 border-t p-2.5',
          collapsed ? 'flex-col' : 'justify-between',
        )}
      >
        {!collapsed && <span className="text-fg-3 px-2 text-[11px]">BrightX admin</span>}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="text-fg-3 hover:bg-surface-2 hover:text-fg flex size-8 items-center justify-center rounded-md"
        >
          {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
        </button>
      </div>
    </aside>
  );
}
