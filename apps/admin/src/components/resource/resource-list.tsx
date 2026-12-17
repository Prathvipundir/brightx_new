'use client';

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Filter,
  MoreHorizontal,
  Plus,
  SearchX,
  X,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, ButtonLink, IconButton } from '@/components/ui/button';
import { Checkbox, Input, SearchInput, SegmentedControl, Select } from '@/components/ui/controls';
import { Badge, Card, EmptyState, Skeleton } from '@/components/ui/display';
import { Menu, Popover, Tabs } from '@/components/ui/overlay';
import { useCtx } from '@/lib/resources/ctx';
import { getResource } from '@/lib/resources';
import type {
  ActionDef,
  AnyResource,
  ColumnDef,
  Ctx,
  FilterDef,
  Option,
} from '@/lib/resources/types';
import { useEnsure, useLoaded } from '@/lib/store';
import { cn, DAY, downloadCsv, formatMoney, formatNumber, NOW } from '@/lib/utils';
import { builtinActions, rowMenuItems, useActionRunner } from './actions';
import { PageHeader } from './page-header';

type Row = { id: string } & Record<string, unknown>;
type Filter = FilterDef<Row>;
type Column = ColumnDef<Row>;

const PAGE_SIZES = [10, 25, 50, 100];

export const DATE_PRESETS: Option[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: '365d', label: 'Last 12 months' },
  { value: 'future', label: 'In the future' },
];

const filterOptions = (filter: Filter, ctx: Ctx): Option[] =>
  filter.type === 'select' || filter.type === 'multi'
    ? typeof filter.options === 'function'
      ? filter.options(ctx)
      : filter.options
    : [];

function matches(filter: Filter, row: Row, ctx: Ctx, raw: string): boolean {
  switch (filter.type) {
    case 'select':
    case 'multi': {
      const selected = raw.split(',');
      const value = filter.value(row, ctx);
      return (Array.isArray(value) ? value : [value]).some((v) => selected.includes(v));
    }
    case 'boolean':
      return filter.value(row, ctx) === (raw === 'true');
    case 'range': {
      const [min, max] = raw.split('~');
      const value = filter.value(row, ctx);
      if (min && value < Number(min)) return false;
      if (max && value > Number(max)) return false;
      return true;
    }
    case 'date': {
      const value = filter.value(row, ctx);
      if (!value) return false;
      const time = new Date(value).getTime();
      if (raw === 'future') return time > NOW.getTime();
      const days = raw === 'today' ? 1 : Number.parseInt(raw, 10);
      return time >= NOW.getTime() - days * DAY && time <= NOW.getTime() + DAY;
    }
  }
}

function describeFilter(filter: Filter, raw: string, ctx: Ctx): string {
  switch (filter.type) {
    case 'select':
    case 'multi': {
      const options = filterOptions(filter, ctx);
      const labels = raw.split(',').map((v) => options.find((o) => o.value === v)?.label ?? v);
      return labels.length > 2
        ? `${labels.slice(0, 2).join(', ')} +${labels.length - 2}`
        : labels.join(', ');
    }
    case 'boolean':
      return raw === 'true' ? (filter.trueLabel ?? 'Yes') : (filter.falseLabel ?? 'No');
    case 'range': {
      const [min, max] = raw.split('~');
      const f = (v: string) =>
        filter.prefix === '₹' ? formatMoney(Number(v)) : formatNumber(Number(v));
      return min && max ? `${f(min)} – ${f(max)}` : min ? `≥ ${f(min)}` : `≤ ${f(max!)}`;
    }
    case 'date':
      return DATE_PRESETS.find((p) => p.value === raw)?.label ?? raw;
  }
}

export function ResourceList({ resourceKey }: { resourceKey: string }) {
  const resource = getResource(resourceKey)!;
  useEnsure([resource.key]);
  const hydrated = useLoaded([resource.key]);
  const canCreate = resource.canCreate !== false && Boolean(resource.form || resource.createHref);
  const Icon = resource.icon;

  return (
    <div className="space-y-5">
      <PageHeader
        title={resource.plural}
        description={resource.description}
        media={
          <span className="bg-accent-soft text-accent-text hidden size-10 shrink-0 items-center justify-center rounded-xl sm:flex">
            <Icon className="size-5" />
          </span>
        }
        actions={
          canCreate && (
            <ButtonLink
              href={resource.createHref ?? `/${resource.key}/new`}
              variant="primary"
              icon={<Plus />}
            >
              Add {resource.singular}
            </ButtonLink>
          )
        }
      />
      {resource.siblings && (
        <Tabs
          tabs={resource.siblings.map((s) => ({ id: s.key, label: s.label, href: `/${s.key}` }))}
          value={resource.key}
        />
      )}
      {hydrated ? <ListBody resource={resource} canCreate={canCreate} /> : <ListSkeleton />}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-10 rounded-lg" />
      <Card className="space-y-3 p-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-9" />
        ))}
      </Card>
    </div>
  );
}

function ListBody({ resource, canCreate }: { resource: AnyResource; canCreate: boolean }) {
  const ctx = useCtx();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { trigger, element } = useActionRunner();
  const rows = ctx.db[resource.key] as unknown as Row[];
  const filters = useMemo(() => (resource.filters ?? []) as Filter[], [resource]);
  const columns = resource.columns as Column[];

  const setParams = (patch: Record<string, string | null | undefined>, resetPage = true) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }
    if (resetPage) next.delete('page');
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  /* Search (local for responsiveness, synced to the URL after a pause). */
  const [query, setQuery] = useState(params.get('q') ?? '');
  const deferredQuery = useDeferredValue(query);
  const urlQuery = params.get('q') ?? '';
  useEffect(() => {
    if (query === urlQuery) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(window.location.search);
      if (query) next.set('q', query);
      else next.delete('q');
      next.delete('page');
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }, 350);
    return () => clearTimeout(timer);
  }, [query, urlQuery, pathname, router]);

  const active: Record<string, string> = {};
  for (const filter of filters) {
    const value = params.get(filter.id);
    if (value) active[filter.id] = value;
  }
  const activeKey = JSON.stringify(active);

  const sortId = params.get('sort') ?? resource.defaultSort.id;
  const desc = params.get('sort') ? params.get('dir') === 'desc' : resource.defaultSort.desc;
  const size = PAGE_SIZES.includes(Number(params.get('size'))) ? Number(params.get('size')) : 25;

  const filtered = useMemo(() => {
    const terms = deferredQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const current = JSON.parse(activeKey) as Record<string, string>;
    const result = rows.filter((row) => {
      if (terms.length) {
        const haystack = resource.searchText(row, ctx).toLowerCase();
        if (!terms.every((term) => haystack.includes(term))) return false;
      }
      for (const filter of filters) {
        const raw = current[filter.id];
        if (raw && !matches(filter, row, ctx, raw)) return false;
      }
      return true;
    });
    const column = columns.find((c) => c.id === sortId);
    const value = (row: Row): string | number =>
      column?.sortValue
        ? column.sortValue(row, ctx)
        : ((row[sortId] as string | number | undefined) ?? '');
    const keyed = result.map((row) => [value(row), row] as const);
    keyed.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0) * (desc ? -1 : 1));
    return keyed.map(([, row]) => row);
  }, [rows, deferredQuery, activeKey, sortId, desc, columns, filters, resource, ctx]);

  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const page = Math.min(pages, Math.max(1, Number(params.get('page')) || 1));
  const visibleRows = filtered.slice((page - 1) * size, page * size);

  /* Columns (visibility remembered per resource). */
  const storageKey = `brightx-admin:columns:${resource.key}`;
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return new Set(JSON.parse(saved) as string[]);
    } catch {
      /* ignore */
    }
    return new Set(columns.filter((c) => c.defaultHidden).map((c) => c.id));
  });
  const toggleColumn = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setHidden(next);
    localStorage.setItem(storageKey, JSON.stringify([...next]));
  };
  const shownColumns = columns.filter((c) => !hidden.has(c.id));

  /* Selection. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectedRows = rows.filter((r) => selected.has(r.id));
  const pageIds = visibleRows.map((r) => r.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const someOnPage = pageIds.some((id) => selected.has(id));
  const clearSelection = () => setSelected(new Set());

  const bulkActions = [
    ...((resource.actions ?? []) as ActionDef<Row>[]).filter((a) => a.bulk),
    ...builtinActions(resource, clearSelection).filter((a) => a.bulk),
  ].filter((a) => !a.visible || selectedRows.some((r) => a.visible!(r, ctx)));
  const runBulk = (action: ActionDef<Row>) => {
    const targets = action.visible
      ? selectedRows.filter((r) => action.visible!(r, ctx))
      : selectedRows;
    trigger(
      {
        ...action,
        run: (rs, actx, values) => {
          action.run(rs, actx, values);
          if (action.id !== '__delete') clearSelection();
        },
      },
      targets,
    );
  };

  const exportCsv = (subset: Row[]) => {
    downloadCsv(
      `${resource.key}-${new Date().toISOString().slice(0, 10)}.csv`,
      subset.map((row) =>
        Object.fromEntries(
          shownColumns.map((c) => [
            c.header,
            c.csv?.(row, ctx) ?? c.sortValue?.(row, ctx) ?? String(row[c.id] ?? ''),
          ]),
        ),
      ),
    );
  };

  const stats = resource.stats?.(rows, ctx) ?? [];
  const activeCount = Object.keys(active).length;
  const clearAll = () => {
    setQuery('');
    setParams({ q: null, ...Object.fromEntries(filters.map((f) => [f.id, null])) });
  };

  const sortBy = (column: Column) => {
    if (!column.sortValue) return;
    if (sortId === column.id) setParams({ sort: column.id, dir: desc ? 'asc' : 'desc' }, false);
    else
      setParams(
        {
          sort: column.id,
          dir: column.align === 'right' || column.id.toLowerCase().includes('at') ? 'desc' : 'asc',
        },
        false,
      );
  };

  return (
    <>
      {stats.length > 0 && (
        <div
          className={cn(
            'grid grid-cols-2 gap-3',
            stats.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3',
          )}
        >
          {stats.map((stat) => {
            const on =
              stat.filter &&
              Object.entries(stat.filter).every(([k, v]) => active[k] === v) &&
              Object.keys(active).length === Object.keys(stat.filter).length;
            const content = (
              <>
                <p className="text-fg-2 flex items-center gap-1.5 text-xs font-medium">
                  {stat.tone && stat.tone !== 'neutral' && (
                    <span
                      className={cn(
                        'size-1.5 rounded-full',
                        {
                          success: 'bg-success',
                          warning: 'bg-warning',
                          danger: 'bg-danger',
                          info: 'bg-info',
                          accent: 'bg-accent',
                        }[stat.tone],
                      )}
                      aria-hidden
                    />
                  )}
                  {stat.label}
                </p>
                <p className="text-fg mt-1 text-xl font-semibold tracking-tight">{stat.value}</p>
                {stat.hint && <p className="text-fg-3 mt-0.5 truncate text-xs">{stat.hint}</p>}
              </>
            );
            return stat.filter ? (
              <button
                key={stat.label}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  on
                    ? clearAll()
                    : setParams({
                        ...Object.fromEntries(filters.map((f) => [f.id, null])),
                        ...stat.filter,
                      })
                }
                className={cn(
                  'bg-surface border-border shadow-card hover:border-border-strong rounded-xl border px-4 py-3 text-left transition-colors',
                  on && 'border-accent ring-accent ring-1',
                )}
              >
                {content}
              </button>
            ) : (
              <div
                key={stat.label}
                className="bg-surface border-border shadow-card rounded-xl border px-4 py-3"
              >
                {content}
              </div>
            );
          })}
        </div>
      )}

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="border-border flex flex-wrap items-center gap-2 border-b p-3">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={`Search ${resource.plural.toLowerCase()}…`}
            className="w-full sm:w-72"
          />
          {filters.length > 0 && (
            <FilterPanel
              filters={filters}
              active={active}
              ctx={ctx}
              onChange={(id, value) => setParams({ [id]: value })}
            />
          )}
          {Object.entries(active).map(([id, raw]) => {
            const filter = filters.find((f) => f.id === id);
            if (!filter) return null;
            return (
              <span
                key={id}
                className="bg-accent-soft text-accent-text inline-flex h-7 max-w-72 items-center gap-1 rounded-full pr-1 pl-2.5 text-xs font-medium"
              >
                <span className="truncate">
                  {filter.label}: {describeFilter(filter, raw, ctx)}
                </span>
                <button
                  type="button"
                  onClick={() => setParams({ [id]: null })}
                  aria-label={`Remove ${filter.label} filter`}
                  className="hover:bg-accent/15 rounded-full p-0.5"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            );
          })}
          {(activeCount > 0 || query) && (
            <Button variant="ghost" size="sm" onClick={clearAll}>
              Clear all
            </Button>
          )}
          <div className="ml-auto flex items-center gap-1">
            <Popover
              width="w-60"
              trigger={(props) => (
                <IconButton {...props} label="Choose columns">
                  <Columns3 />
                </IconButton>
              )}
            >
              <p className="text-fg-3 px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide uppercase">
                Columns
              </p>
              {columns.map((column) => (
                <div key={column.id} className="hover:bg-surface-2 rounded-lg px-2.5 py-1.5">
                  <Checkbox
                    checked={!hidden.has(column.id)}
                    disabled={column.pinned}
                    onChange={() => toggleColumn(column.id)}
                    label={column.header}
                  />
                </div>
              ))}
            </Popover>
            <IconButton label="Export as CSV" onClick={() => exportCsv(filtered)}>
              <Download />
            </IconButton>
          </div>
        </div>

        {/* Bulk bar */}
        {selected.size > 0 && (
          <div className="bg-accent-soft/60 border-border flex flex-wrap items-center gap-2 border-b px-3 py-2">
            <span className="text-fg text-[13px] font-medium">
              {formatNumber(selected.size)} selected
            </span>
            {allOnPage &&
              filtered.length > visibleRows.length &&
              selected.size < filtered.length && (
                <button
                  type="button"
                  className="text-accent-text text-[13px] font-medium hover:underline"
                  onClick={() => setSelected(new Set(filtered.map((r) => r.id)))}
                >
                  Select all {formatNumber(filtered.length)}
                </button>
              )}
            <span className="bg-border mx-1 h-5 w-px" aria-hidden />
            {bulkActions.map((action) => {
              const ActionIcon = action.icon;
              return (
                <Button
                  key={action.id}
                  size="sm"
                  variant={action.tone === 'danger' ? 'danger' : 'secondary'}
                  icon={ActionIcon ? <ActionIcon /> : undefined}
                  onClick={() => runBulk(action)}
                >
                  {action.label}
                </Button>
              );
            })}
            <Button size="sm" icon={<Download />} onClick={() => exportCsv(selectedRows)}>
              Export
            </Button>
            <Button size="sm" variant="ghost" onClick={clearSelection} className="ml-auto">
              Clear selection
            </Button>
          </div>
        )}

        {/* Table */}
        {rows.length === 0 ? (
          <EmptyState
            icon={<resource.icon className="size-5" />}
            title={`No ${resource.plural.toLowerCase()} yet`}
            description={resource.description}
            action={
              canCreate && (
                <ButtonLink
                  href={resource.createHref ?? `/${resource.key}/new`}
                  variant="primary"
                  icon={<Plus />}
                >
                  Add {resource.singular}
                </ButtonLink>
              )
            }
            className="py-16"
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<SearchX className="size-5" />}
            title="No matching results"
            description="Try a different search, or remove some filters."
            action={<Button onClick={clearAll}>Clear search and filters</Button>}
            className="py-16"
          />
        ) : (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-border bg-surface-2/60 border-b">
                  <th scope="col" className="w-10 py-2 pr-1 pl-4">
                    <Checkbox
                      checked={allOnPage}
                      indeterminate={!allOnPage && someOnPage}
                      onChange={(checked) => {
                        const next = new Set(selected);
                        for (const id of pageIds) {
                          if (checked) next.add(id);
                          else next.delete(id);
                        }
                        setSelected(next);
                      }}
                      aria-label="Select all on this page"
                    />
                  </th>
                  {shownColumns.map((column) => {
                    const sorted = sortId === column.id;
                    const SortIcon = sorted ? (desc ? ArrowDown : ArrowUp) : ArrowUpDown;
                    return (
                      <th
                        key={column.id}
                        scope="col"
                        aria-sort={sorted ? (desc ? 'descending' : 'ascending') : undefined}
                        className={cn(
                          'text-fg-3 px-3 py-2 text-xs font-medium whitespace-nowrap',
                          column.align === 'right' ? 'text-right' : 'text-left',
                          column.width,
                        )}
                      >
                        {column.sortValue ? (
                          <button
                            type="button"
                            onClick={() => sortBy(column)}
                            className={cn(
                              'group hover:text-fg inline-flex items-center gap-1',
                              sorted && 'text-fg',
                              column.align === 'right' && 'flex-row-reverse',
                            )}
                          >
                            {column.header}
                            <SortIcon
                              className={cn(
                                'size-3.5',
                                !sorted && 'opacity-0 group-hover:opacity-60',
                              )}
                            />
                          </button>
                        ) : (
                          column.header
                        )}
                      </th>
                    );
                  })}
                  <th scope="col" className="w-12">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {visibleRows.map((row) => {
                  const isSelected = selected.has(row.id);
                  return (
                    <tr
                      key={row.id}
                      onClick={() => router.push(`/${resource.key}/${row.id}`)}
                      className={cn(
                        'group cursor-pointer transition-colors',
                        isSelected ? 'bg-accent-soft/40' : 'hover:bg-surface-2/70',
                      )}
                    >
                      <td className="py-2.5 pr-1 pl-4" onClick={(event) => event.stopPropagation()}>
                        <Checkbox
                          checked={isSelected}
                          onChange={(checked) => {
                            const next = new Set(selected);
                            if (checked) next.add(row.id);
                            else next.delete(row.id);
                            setSelected(next);
                          }}
                          aria-label={`Select ${resource.title(row, ctx)}`}
                        />
                      </td>
                      {shownColumns.map((column) => (
                        <td
                          key={column.id}
                          className={cn(
                            'px-3 py-2.5',
                            column.align === 'right' ? 'text-right' : 'text-left',
                            column.width,
                          )}
                        >
                          {column.cell(row, ctx)}
                        </td>
                      ))}
                      <td className="pr-3 text-right" onClick={(event) => event.stopPropagation()}>
                        <Menu
                          width="w-56"
                          trigger={(props) => (
                            <IconButton
                              {...props}
                              size="sm"
                              label={`Actions for ${resource.title(row, ctx)}`}
                            >
                              <MoreHorizontal />
                            </IconButton>
                          )}
                          items={rowMenuItems(resource, row, ctx, trigger, { includeView: true })}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filtered.length > 0 && (
          <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5">
            <p className="text-fg-2 text-xs">
              Showing{' '}
              <span className="text-fg tabular font-medium">
                {formatNumber((page - 1) * size + 1)}–
                {formatNumber(Math.min(page * size, filtered.length))}
              </span>{' '}
              of{' '}
              <span className="text-fg tabular font-medium">{formatNumber(filtered.length)}</span>
              {filtered.length !== rows.length && (
                <span className="text-fg-3"> (filtered from {formatNumber(rows.length)})</span>
              )}
            </p>
            <div className="flex items-center gap-3">
              <label className="text-fg-2 hidden items-center gap-2 text-xs sm:flex">
                Rows per page
                <Select
                  value={String(size)}
                  onChange={(e) => setParams({ size: e.target.value })}
                  options={PAGE_SIZES.map((s) => ({ value: String(s), label: String(s) }))}
                  className="w-20 [&_select]:h-8"
                />
              </label>
              <Pagination
                page={page}
                pages={pages}
                onChange={(p) => setParams({ page: p === 1 ? null : String(p) }, false)}
              />
            </div>
          </div>
        )}
      </Card>
      {element}
    </>
  );
}

export function Pagination({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  const numbers: (number | '…')[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) numbers.push(p);
    else if (numbers[numbers.length - 1] !== '…') numbers.push('…');
  }
  return (
    <nav aria-label="Pagination" className="flex items-center gap-1">
      <IconButton
        size="sm"
        label="Previous page"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft />
      </IconButton>
      {numbers.map((n, i) =>
        n === '…' ? (
          <span key={`gap-${i}`} className="text-fg-3 px-1 text-xs">
            …
          </span>
        ) : (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-current={n === page ? 'page' : undefined}
            className={cn(
              'tabular h-7 min-w-7 rounded-md px-1.5 text-xs font-medium',
              n === page ? 'bg-accent text-on-accent' : 'text-fg-2 hover:bg-surface-2',
            )}
          >
            {n}
          </button>
        ),
      )}
      <IconButton
        size="sm"
        label="Next page"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight />
      </IconButton>
    </nav>
  );
}

function FilterPanel({
  filters,
  active,
  ctx,
  onChange,
}: {
  filters: Filter[];
  active: Record<string, string>;
  ctx: Ctx;
  onChange: (id: string, value: string | null) => void;
}) {
  const count = Object.keys(active).length;
  return (
    <Popover
      align="start"
      width="w-80"
      trigger={(props) => (
        <Button {...props} size="sm" icon={<Filter />} className="h-9">
          Filters
          {count > 0 && <Badge tone="accent">{count}</Badge>}
        </Button>
      )}
    >
      <div className="divide-border divide-y">
        {filters.map((filter) => (
          <FilterSection
            key={filter.id}
            filter={filter}
            raw={active[filter.id] ?? ''}
            ctx={ctx}
            onChange={(value) => onChange(filter.id, value)}
          />
        ))}
      </div>
    </Popover>
  );
}

function FilterSection({
  filter,
  raw,
  ctx,
  onChange,
}: {
  filter: Filter;
  raw: string;
  ctx: Ctx;
  onChange: (value: string | null) => void;
}) {
  let body: ReactNode = null;
  if (filter.type === 'select' || filter.type === 'multi') {
    const options = filterOptions(filter, ctx);
    const selected = new Set(raw ? raw.split(',') : []);
    body = (
      <div className="max-h-48 scrollbar-thin space-y-0.5 overflow-y-auto">
        {options.map((option) => (
          <div key={option.value} className="hover:bg-surface-2 rounded-md px-1.5 py-1">
            <Checkbox
              checked={selected.has(option.value)}
              label={option.label}
              onChange={(checked) => {
                const next = new Set(selected);
                if (checked) next.add(option.value);
                else next.delete(option.value);
                onChange(next.size ? [...next].join(',') : null);
              }}
            />
          </div>
        ))}
      </div>
    );
  } else if (filter.type === 'boolean') {
    body = (
      <SegmentedControl
        size="sm"
        label={filter.label}
        value={(raw || 'any') as 'any' | 'true' | 'false'}
        onChange={(value) => onChange(value === 'any' ? null : value)}
        options={[
          { value: 'any', label: 'Any' },
          { value: 'true', label: filter.trueLabel ?? 'Yes' },
          { value: 'false', label: filter.falseLabel ?? 'No' },
        ]}
      />
    );
  } else if (filter.type === 'range') {
    const [min = '', max = ''] = raw.split('~');
    const set = (lo: string, hi: string) => onChange(lo || hi ? `${lo}~${hi}` : null);
    body = (
      <div className="flex items-center gap-2">
        <Input
          type="number"
          placeholder="Min"
          prefix={filter.prefix}
          value={min}
          onChange={(e) => set(e.target.value, max)}
          className="[&_input]:h-8"
          aria-label={`${filter.label} minimum`}
        />
        <span className="text-fg-3">–</span>
        <Input
          type="number"
          placeholder="Max"
          prefix={filter.prefix}
          value={max}
          onChange={(e) => set(min, e.target.value)}
          className="[&_input]:h-8"
          aria-label={`${filter.label} maximum`}
        />
      </div>
    );
  } else if (filter.type === 'date') {
    body = (
      <Select
        value={raw}
        onChange={(e) => onChange(e.target.value || null)}
        options={DATE_PRESETS}
        placeholder="Any time"
        className="[&_select]:h-8"
        aria-label={filter.label}
      />
    );
  }
  return (
    <div className="space-y-2 px-2.5 py-3">
      <div className="flex items-center justify-between">
        <p className="text-fg text-xs font-semibold">{filter.label}</p>
        {raw && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-accent-text text-xs hover:underline"
          >
            Reset
          </button>
        )}
      </div>
      {body}
    </div>
  );
}
