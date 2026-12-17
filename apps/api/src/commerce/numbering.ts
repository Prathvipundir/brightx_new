import type { Prisma } from '@brightxstain/database';

/** Atomically increments and returns a named counter (safe under concurrency). */
export async function nextCounter(tx: Prisma.TransactionClient, key: string): Promise<number> {
  const [row] = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO counters (key, value) VALUES (${key}, 1)
    ON CONFLICT (key) DO UPDATE SET value = counters.value + 1
    RETURNING value`;
  return row!.value;
}

/** Indian financial year (April-March) label, e.g. 2026-27. Pure. */
export function financialYear(date: Date): string {
  const year = date.getUTCFullYear();
  const start = date.getUTCMonth() >= 3 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export async function nextOrderNumber(tx: Prisma.TransactionClient, prefix: string): Promise<string> {
  return `${prefix.endsWith('-') ? prefix : `${prefix}-`}${100000 + (await nextCounter(tx, 'order'))}`;
}

export async function nextReturnNumber(tx: Prisma.TransactionClient): Promise<string> {
  return `RT-${10000 + (await nextCounter(tx, 'return'))}`;
}

export async function nextRefundNumber(tx: Prisma.TransactionClient): Promise<string> {
  return `RF-${10000 + (await nextCounter(tx, 'refund'))}`;
}

/** Invoice series restart every financial year, as GST rules expect. */
export async function nextInvoiceNumber(
  tx: Prisma.TransactionClient,
  type: 'TAX_INVOICE' | 'CREDIT_NOTE',
  at: Date = new Date(),
): Promise<string> {
  const fy = financialYear(at);
  const series = type === 'TAX_INVOICE' ? 'INV' : 'CN';
  const n = await nextCounter(tx, `${series}/${fy}`);
  return `${series}/${fy}/${String(n).padStart(6, '0')}`;
}
