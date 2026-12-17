'use client';

import { Check, Minus } from 'lucide-react';
import type { PermissionAction, Role } from '@/lib/types';
import { cn, titleCase } from '@/lib/utils';

const ACTIONS: PermissionAction[] = ['view', 'create', 'edit', 'delete'];

/** The API's permission modules, grouped as in the sidebar. */
const GROUPS: [string, string[]][] = [
  ['Overview', ['dashboard', 'reports']],
  ['Catalog', ['products', 'categories', 'brands', 'attributes', 'pricing', 'gst']],
  ['Inventory', ['inventory', 'warehouses']],
  ['Sales', ['orders', 'payments', 'refunds', 'shipments', 'returns']],
  ['Customers', ['customers', 'loyalty', 'reviews']],
  ['Marketing & content', ['coupons', 'marketing', 'seo', 'cms', 'notifications']],
  ['Administration', ['integrations', 'users', 'roles', 'settings', 'audit-logs']],
];

const label = (module: string) =>
  module === 'cms' ? 'CMS' : module === 'seo' ? 'SEO' : module === 'gst' ? 'GST rates' : titleCase(module.replace(/-/g, ' '));

/** Module × action grid. Read-only when `onChange` is omitted. */
export function PermissionMatrix({
  value,
  onChange,
}: {
  value: Role['permissions'] | undefined;
  onChange?: (value: Role['permissions']) => void;
}) {
  const permissions = value ?? {};
  const has = (module: string, action: PermissionAction) =>
    permissions[module]?.includes(action) ?? false;

  const toggle = (module: string, action: PermissionAction) => {
    if (!onChange) return;
    const current = new Set(permissions[module] ?? []);
    if (current.has(action)) {
      current.delete(action);
      if (action === 'view') current.clear(); // can't change what you can't see
    } else {
      current.add(action);
      current.add('view');
    }
    onChange({ ...permissions, [module]: ACTIONS.filter((a) => current.has(a)) });
  };

  const toggleColumn = (action: PermissionAction) => {
    if (!onChange) return;
    const modules = GROUPS.flatMap(([, m]) => m);
    const all = modules.every((m) => has(m, action));
    const next: Role['permissions'] = { ...permissions };
    for (const m of modules) {
      const set = new Set(next[m] ?? []);
      if (all) {
        set.delete(action);
        if (action === 'view') set.clear();
      } else {
        set.add(action);
        set.add('view');
      }
      next[m] = ACTIONS.filter((a) => set.has(a));
    }
    onChange(next);
  };

  return (
    <div className="border-border overflow-x-auto rounded-xl border">
      <table className="w-full min-w-[520px] text-[13px]">
        <thead>
          <tr className="border-border bg-surface-2 border-b">
            <th scope="col" className="text-fg-3 px-4 py-2 text-left text-xs font-medium">
              Module
            </th>
            {ACTIONS.map((action) => (
              <th
                key={action}
                scope="col"
                className="text-fg-3 w-24 px-2 py-2 text-center text-xs font-medium"
              >
                {onChange ? (
                  <button
                    type="button"
                    onClick={() => toggleColumn(action)}
                    className="hover:text-fg rounded px-1.5 py-0.5"
                    title={`Toggle ${action} for every module`}
                  >
                    {titleCase(action)}
                  </button>
                ) : (
                  titleCase(action)
                )}
              </th>
            ))}
          </tr>
        </thead>
        {GROUPS.map(([group, modules]) => (
          <tbody key={group} className="divide-border divide-y">
            <tr className="bg-surface-2/50">
              <th
                colSpan={5}
                scope="colgroup"
                className="text-fg-3 border-border border-y px-4 py-1.5 text-left text-[11px] font-semibold tracking-wide uppercase"
              >
                {group}
              </th>
            </tr>
            {modules.map((module) => (
              <tr key={module}>
                <th scope="row" className="text-fg px-4 py-2 text-left font-medium">
                  {label(module)}
                </th>
                {ACTIONS.map((action) => {
                  const on = has(module, action);
                  return (
                    <td key={action} className="px-2 py-1.5 text-center">
                      {onChange ? (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          aria-label={`${titleCase(action)} ${label(module)}`}
                          onClick={() => toggle(module, action)}
                          className={cn(
                            'inline-flex size-5 items-center justify-center rounded border transition-colors',
                            on
                              ? 'bg-accent border-accent text-on-accent'
                              : 'border-border-strong bg-surface hover:border-accent',
                          )}
                        >
                          {on && <Check className="size-3.5" strokeWidth={3} />}
                        </button>
                      ) : on ? (
                        <Check className="text-success mx-auto size-4" aria-label="Allowed" />
                      ) : (
                        <Minus className="text-fg-3/60 mx-auto size-4" aria-label="Not allowed" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
