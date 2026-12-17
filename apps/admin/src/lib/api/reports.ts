'use client';

import { useEffect, useState } from 'react';
import { useAdmin } from '../store';
import { api, errorMessage, rupees, type Query } from './client';

/* Response shapes of /reports/* (amounts in paise, as the API sends them). */

export interface SeriesPoint {
  period: string;
  revenue: number;
  orders: number;
  discounts: number;
  tax: number;
}
export interface DashboardReport {
  revenue: { value: number; changePct: number | null };
  orders: { value: number; changePct: number | null };
  averageOrderValue: { value: number; changePct: number | null };
  refunds: { value: number };
  newCustomers: number;
  queues: { awaitingPayment: number; toShip: number; openReturns: number; lowStockVariants: number };
  series: SeriesPoint[];
}
export interface SalesReport {
  series: SeriesPoint[];
  byPaymentMethod: { method: string; orders: number; revenue: number }[];
  byChannel: { channel: string; orders: number; revenue: number }[];
}
export interface TopProduct {
  productId: string;
  name: string;
  brand: string;
  units: number;
  revenue: number;
  returned: number;
  returnRatePct: number;
}
export interface CustomersReport {
  buyers: number;
  repeatBuyers: number;
  repeatRatePct: number;
  topCustomers: { id: string; name: string; email: string; orders: number; revenue: number }[];
}
export interface InventoryValuation {
  warehouses: {
    warehouse: string;
    units: number;
    reserved: number;
    skus: number;
    costValue: number;
    retailValue: number;
  }[];
  total: { units: number; costValue: number; retailValue: number };
}
export interface GstReport {
  byRate: { rateBps: number; taxable: number; cgst: number; sgst: number; igst: number }[];
  byHsn: { hsnCode: string; taxable: number; tax: number }[];
  total: { taxable: number; cgst: number; sgst: number; igst: number };
  documents: { type: string; _count: number }[];
}

const DAY = 86_400_000;
const istDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });

/** YYYY-MM-DD in India time. */
export const isoDay = (date: Date) => istDate.format(date);

/** The `from`/`to` query for the last `days` days, shifted back by `offset` days. */
export function rangeQuery(days: number, offset = 0): Query {
  const end = Date.now() - offset * DAY;
  return { from: isoDay(new Date(end - (days - 1) * DAY)), to: isoDay(new Date(end)) };
}

/** Every day key in the range, oldest first, so gaps in the API series become zeros. */
export function dayKeys(days: number, offset = 0): string[] {
  const end = Date.now() - offset * DAY;
  return Array.from({ length: days }, (_, i) => isoDay(new Date(end - (days - 1 - i) * DAY)));
}

/** Aligns an API series to day keys; values are converted from paise when `money` is set. */
export function align(
  series: SeriesPoint[],
  keys: string[],
  pick: (point: SeriesPoint) => number,
  money = false,
): number[] {
  const byDay = new Map(series.map((p) => [p.period, p]));
  return keys.map((key) => {
    const point = byDay.get(key);
    if (!point) return 0;
    return money ? rupees(pick(point)) : pick(point);
  });
}

/**
 * Fetches JSON from the API when the path or query changes. Changing `refreshKey` refetches
 * in the background, keeping the previous data on screen meanwhile.
 */
export function useApi<T>(path: string | null, query: Query = {}, refreshKey?: string) {
  const signedIn = useAdmin((state) => Boolean(state.session));
  const key = path ? `${path}?${JSON.stringify(query)}` : '';
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key: '' });
  useEffect(() => {
    if (!path || !signedIn) return;
    let live = true;
    api<T>(path, { query })
      .then((data) => live && setState({ key, data }))
      .catch((error) => live && setState({ key, error: errorMessage(error) }));
    return () => {
      live = false;
    };
    // `key` captures path and query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, signedIn, refreshKey]);
  const current = state.key === key;
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : undefined,
    loading: !current,
  };
}

/** Downloads a server-generated CSV report. */
export async function downloadReport(path: string, query: Query, name: string) {
  const csv = await api<string>(path, { query: { ...query, format: 'csv' }, text: true });
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${isoDay(new Date())}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
