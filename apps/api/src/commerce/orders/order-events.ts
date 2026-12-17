import type { OrderStatus, Prisma } from '@brightxstain/database';

/** Appends an entry to the order timeline (status history). */
export function addOrderEvent(
  tx: Prisma.TransactionClient,
  orderId: string,
  event: { status?: OrderStatus; label: string; note?: string; actorName?: string; isPublic?: boolean },
) {
  return tx.orderEvent.create({
    data: {
      orderId,
      status: event.status ?? null,
      label: event.label.slice(0, 160),
      note: event.note?.slice(0, 500),
      actorName: event.actorName ?? 'System',
      isPublic: event.isPublic ?? true,
    },
  });
}

/** Locks the order row for the rest of the transaction (serialises concurrent changes). */
export async function lockOrder(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
}

export const formatRupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
