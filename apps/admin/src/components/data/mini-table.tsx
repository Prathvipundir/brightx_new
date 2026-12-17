'use client';

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/ui/display';
import { cn } from '@/lib/utils';

export interface MiniColumn<T> {
  header: string;
  cell: (row: T) => ReactNode;
  align?: 'left' | 'right';
  className?: string;
}

/** Compact read-only table for related records on detail pages. */
export function MiniTable<T>({
  rows,
  columns,
  href,
  empty = 'Nothing here yet.',
  max,
  footer,
}: {
  rows: T[];
  columns: MiniColumn<T>[];
  href?: (row: T) => string | undefined;
  empty?: string;
  max?: number;
  footer?: ReactNode;
}) {
  const router = useRouter();
  const shown = max ? rows.slice(0, max) : rows;
  if (!rows.length) return <EmptyState title={empty} className="py-10" />;
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-border text-fg-3 border-b text-xs">
            {columns.map((column) => (
              <th
                key={column.header}
                scope="col"
                className={cn(
                  'px-4 py-2 font-medium whitespace-nowrap',
                  column.align === 'right' ? 'text-right' : 'text-left',
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-border divide-y">
          {shown.map((row, index) => {
            const link = href?.(row);
            return (
              <tr
                key={index}
                onClick={link ? () => router.push(link) : undefined}
                className={cn(link && 'hover:bg-surface-2 cursor-pointer')}
              >
                {columns.map((column) => (
                  <td
                    key={column.header}
                    className={cn(
                      'px-4 py-2.5',
                      column.align === 'right' ? 'tabular text-right' : 'text-left',
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {(footer || (max && rows.length > max)) && (
        <div className="border-border text-fg-3 border-t px-4 py-2.5 text-xs">
          {footer ?? `Showing ${max} of ${rows.length.toLocaleString('en-IN')}`}
        </div>
      )}
    </div>
  );
}
