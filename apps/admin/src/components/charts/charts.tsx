'use client';

import Link from 'next/link';
import { Table2, BarChart3 } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconButton } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/display';
import { cn } from '@/lib/utils';

/* Hand-built SVG charts. Marks: 2px lines, bars ≤ 24px with 4px rounded data
   ends, hairline grids, 10% area wash. Text always uses text tokens; colour
   only identifies series. Every chart can switch to a table view. */

export const SERIES = [
  'var(--series-1)',
  'var(--series-2)',
  'var(--series-3)',
  'var(--series-4)',
  'var(--series-5)',
];

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry!.contentRect.width)),
    );
    observer.observe(node);
    setWidth(Math.floor(node.getBoundingClientRect().width));
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** "Nice" axis maximum and tick step for a value range. */
function niceScale(max: number, ticks = 4) {
  if (max <= 0) return { max: 1, step: 0.25 };
  const raw = max / ticks;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  return { max: Math.ceil(max / step) * step, step };
}

function Tooltip({
  x,
  y,
  width,
  children,
}: {
  x: number;
  y: number;
  width: number;
  children: ReactNode;
}) {
  const flip = x > width - 180;
  return (
    <div
      className="bg-surface border-border shadow-pop pointer-events-none absolute z-10 min-w-36 rounded-lg border px-3 py-2 text-xs"
      style={{
        left: flip ? undefined : x + 12,
        right: flip ? width - x + 12 : undefined,
        top: Math.max(0, y - 8),
      }}
    >
      {children}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="text-fg-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.dashed ? (
            <svg width="14" height="4" aria-hidden>
              <line
                x1="0"
                y1="2"
                x2="14"
                y2="2"
                stroke={item.color}
                strokeWidth="2"
                strokeDasharray="3 2"
              />
            </svg>
          ) : (
            <span className="size-2.5 rounded-sm" style={{ background: item.color }} aria-hidden />
          )}
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------- Line ---------------------------------- */

export interface LineSeries {
  id: string;
  label: string;
  values: number[];
  color?: string;
  dashed?: boolean;
}

export function LineChart({
  labels,
  series,
  format,
  height = 240,
  tooltipLabel,
}: {
  labels: string[];
  series: LineSeries[];
  format: (value: number) => string;
  height?: number;
  /** Longer label for the tooltip (defaults to the axis label). */
  tooltipLabel?: (index: number) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const gradient = useId();
  const n = labels.length;
  const { max, step } = niceScale(Math.max(0, ...series.flatMap((s) => s.values)));
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const left = Math.max(...ticks.map((t) => format(t).length)) * 6.4 + 12;
  const top = 8;
  const bottom = 24;
  const plotW = Math.max(0, width - left - 8);
  const plotH = height - top - bottom;
  const x = (i: number) => left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 72))));
  const colours = series.map((s, i) => s.color ?? SERIES[i]!);

  const path = (values: number[]) =>
    values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const pick = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left - left;
    setActive(Math.max(0, Math.min(n - 1, Math.round((px / plotW) * (n - 1)))));
  };

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`Line chart: ${series.map((s) => s.label).join(', ')}`}
          tabIndex={0}
          className="outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          onPointerMove={(event) =>
            pick(event.clientX, event.currentTarget.getBoundingClientRect())
          }
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') setActive((a) => Math.min(n - 1, (a ?? -1) + 1));
            if (event.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? n) - 1));
          }}
        >
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={colours[0]} stopOpacity="0.12" />
              <stop offset="100%" stopColor={colours[0]} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={left}
                x2={left + plotW}
                y1={y(t)}
                y2={y(t)}
                stroke={t === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)'}
                strokeWidth="1"
                shapeRendering="crispEdges"
              />
              <text
                x={left - 8}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-fg-3 tabular text-[11px]"
              >
                {format(t)}
              </text>
            </g>
          ))}
          {labels.map((label, i) =>
            i === n - 1 || (i % every === 0 && n - 1 - i >= every * 0.75) ? (
              <text
                key={i}
                x={x(i)}
                y={height - 6}
                textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
                className="fill-fg-3 text-[11px]"
              >
                {label}
              </text>
            ) : null,
          )}
          {series[0] && (
            <path
              d={`${path(series[0].values)}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`}
              fill={`url(#${gradient})`}
            />
          )}
          {[...series].reverse().map((s) => {
            const index = series.indexOf(s);
            return (
              <path
                key={s.id}
                d={path(s.values)}
                fill="none"
                stroke={colours[index]}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={s.dashed ? '4 4' : undefined}
              />
            );
          })}
          {active !== null && (
            <g>
              <line
                x1={x(active)}
                x2={x(active)}
                y1={top}
                y2={top + plotH}
                stroke="var(--chart-axis)"
                strokeWidth="1"
              />
              {series.map((s, i) => (
                <circle
                  key={s.id}
                  cx={x(active)}
                  cy={y(s.values[active] ?? 0)}
                  r="4"
                  fill={colours[i]}
                  stroke="var(--surface)"
                  strokeWidth="2"
                />
              ))}
            </g>
          )}
        </svg>
      )}
      {active !== null && width > 0 && (
        <Tooltip x={x(active)} y={top} width={width}>
          <p className="text-fg mb-1 font-medium">{tooltipLabel?.(active) ?? labels[active]}</p>
          {series.map((s, i) => (
            <p key={s.id} className="text-fg-2 flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-sm" style={{ background: colours[i] }} />
                {s.label}
              </span>
              <span className="text-fg tabular font-medium">{format(s.values[active] ?? 0)}</span>
            </p>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

/* ----------------------------------- Bars ---------------------------------- */

export function BarChart({
  data,
  format,
  height = 220,
  color = SERIES[0]!,
  highlightLast,
}: {
  data: { label: string; value: number; hint?: string }[];
  format: (value: number) => string;
  height?: number;
  color?: string;
  highlightLast?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const { max, step } = niceScale(Math.max(0, ...data.map((d) => d.value)));
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const left = Math.max(...ticks.map((t) => format(t).length)) * 6.4 + 12;
  const top = 8;
  const bottom = 24;
  const plotW = Math.max(0, width - left - 4);
  const plotH = height - top - bottom;
  const band = data.length ? plotW / data.length : 0;
  const barW = Math.min(24, Math.max(2, band * 0.62));
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(plotW / 56))));
  const r = Math.min(4, barW / 2);

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Bar chart">
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={left}
                x2={left + plotW}
                y1={y(t)}
                y2={y(t)}
                stroke={t === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)'}
                strokeWidth="1"
                shapeRendering="crispEdges"
              />
              <text
                x={left - 8}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-fg-3 tabular text-[11px]"
              >
                {format(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = left + band * i + band / 2;
            const h = Math.max(0, y(0) - y(d.value));
            const x0 = cx - barW / 2;
            const y0 = y(d.value);
            const rr = Math.min(r, h);
            const shape =
              h > 0
                ? `M${x0},${y(0)}V${y0 + rr}Q${x0},${y0} ${x0 + rr},${y0}H${x0 + barW - rr}Q${x0 + barW},${y0} ${x0 + barW},${y0 + rr}V${y(0)}Z`
                : '';
            const muted = highlightLast && i !== data.length - 1;
            return (
              <g
                key={d.label + i}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
              >
                <rect x={left + band * i} y={top} width={band} height={plotH} fill="transparent" />
                {shape && (
                  <path
                    d={shape}
                    fill={color}
                    opacity={active === null || active === i ? (muted ? 0.55 : 1) : 0.35}
                  />
                )}
                {i % every === 0 && (
                  <text x={cx} y={height - 6} textAnchor="middle" className="fill-fg-3 text-[11px]">
                    {d.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {active !== null && width > 0 && data[active] && (
        <Tooltip x={left + band * active + band / 2} y={y(data[active].value) - 30} width={width}>
          <p className="text-fg font-medium">{data[active].hint ?? data[active].label}</p>
          <p className="text-fg-2 tabular">{format(data[active].value)}</p>
        </Tooltip>
      )}
    </div>
  );
}

/** Ranked horizontal bars with labels and values in text tokens. */
export function BarList({
  items,
  format,
  color = SERIES[0]!,
  max: maxRows,
}: {
  items: { id: string; label: ReactNode; value: number; href?: string; hint?: ReactNode }[];
  format: (value: number) => string;
  color?: string;
  max?: number;
}) {
  const shown = maxRows ? items.slice(0, maxRows) : items;
  const top = Math.max(1, ...shown.map((i) => i.value));
  return (
    <ul className="space-y-3">
      {shown.map((item) => {
        const label = (
          <span className="text-fg min-w-0 truncate text-[13px]">
            {item.label}
            {item.hint && <span className="text-fg-3 ml-1.5 text-xs">{item.hint}</span>}
          </span>
        );
        return (
          <li key={item.id}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              {item.href ? (
                <Link href={item.href} className="min-w-0 truncate hover:underline">
                  {label}
                </Link>
              ) : (
                label
              )}
              <span className="text-fg tabular shrink-0 text-[13px] font-medium">
                {format(item.value)}
              </span>
            </div>
            <div className="bg-surface-2 h-2 overflow-hidden rounded-full">
              <div
                className="h-full rounded-full"
                style={{ width: `${(item.value / top) * 100}%`, background: color }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Parts of a whole: one bar, 2px surface gaps, legend with values. */
export function SegmentedBar({
  segments,
  format,
}: {
  segments: { label: string; value: number; color?: string }[];
  format: (value: number) => string;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0) || 1;
  const [active, setActive] = useState<number | null>(null);
  return (
    <div>
      <div
        className="flex h-3 gap-0.5 overflow-hidden rounded-full"
        role="img"
        aria-label={segments
          .map((s) => `${s.label} ${Math.round((s.value / total) * 100)}%`)
          .join(', ')}
      >
        {segments.map((s, i) =>
          s.value > 0 ? (
            <div
              key={s.label}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              className="h-full transition-opacity first:rounded-l-full last:rounded-r-full"
              style={{
                width: `${(s.value / total) * 100}%`,
                background: s.color ?? SERIES[i % SERIES.length],
                opacity: active === null || active === i ? 1 : 0.4,
              }}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-4 space-y-2">
        {segments.map((s, i) => (
          <li
            key={s.label}
            className={cn(
              'flex items-center justify-between gap-3 text-[13px] transition-opacity',
              active !== null && active !== i && 'opacity-50',
            )}
          >
            <span className="text-fg-2 flex items-center gap-2">
              <span
                className="size-2.5 rounded-sm"
                style={{ background: s.color ?? SERIES[i % SERIES.length] }}
                aria-hidden
              />
              {s.label}
            </span>
            <span className="text-fg tabular">
              {format(s.value)}{' '}
              <span className="text-fg-3 ml-1 inline-block w-10 text-right text-xs">
                {Math.round((s.value / total) * 100)}%
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Sparkline({
  values,
  color = SERIES[0]!,
  className,
  label,
}: {
  values: number[];
  color?: string;
  className?: string;
  label?: string;
}) {
  const gradient = useId();
  const w = 100;
  const h = 32;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pts = values.map(
    (v, i) =>
      [
        (i / Math.max(1, values.length - 1)) * w,
        h - 2 - ((v - min) / (max - min || 1)) * (h - 4),
      ] as const,
  );
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className={cn('h-8 w-full', className)}
      role="img"
      aria-label={label ?? 'Trend'}
    >
      <defs>
        <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.14" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${w},${h}L0,${h}Z`} fill={`url(#${gradient})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* --------------------------------- Container -------------------------------- */

export interface ChartTable {
  columns: string[];
  rows: (string | number)[][];
}

/** Card with a title, optional legend/action, and a chart ⇄ table toggle. */
export function ChartCard({
  title,
  description,
  action,
  legend,
  table,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  legend?: ReactNode;
  table?: ChartTable;
  children: ReactNode;
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const toggle = useMemo(
    () =>
      table ? (
        <IconButton
          size="sm"
          label={asTable ? 'Show chart' : 'Show as table'}
          onClick={() => setAsTable((v) => !v)}
        >
          {asTable ? <BarChart3 /> : <Table2 />}
        </IconButton>
      ) : null,
    [table, asTable],
  );
  return (
    <Card className={cn('flex flex-col', className)}>
      <CardHeader
        title={title}
        description={description}
        action={
          <>
            {action}
            {toggle}
          </>
        }
      />
      {legend && <div className="px-5 pb-2">{legend}</div>}
      <div className="flex-1 px-5 pb-5">
        {asTable && table ? (
          <div className="max-h-72 scrollbar-thin overflow-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface sticky top-0">
                <tr className="border-border text-fg-3 border-b text-xs">
                  {table.columns.map((c, i) => (
                    <th
                      key={c}
                      scope="col"
                      className={cn('py-2 font-medium', i ? 'text-right' : 'text-left')}
                    >
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {table.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, i) => (
                      <td
                        key={i}
                        className={cn('text-fg-2 py-1.5', i ? 'tabular text-right' : 'text-left')}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
}
