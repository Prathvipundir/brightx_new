import { Suspense } from 'react';
import { OrderDetails } from './order-details';
import { Skeleton } from '@/components/ui/primitives';

export const metadata = { title: 'Order details' };

// Order data is private to the signed-in customer and loaded in the browser.
export const instant = false;

export default function OrderDetailsPage({ params }: PageProps<'/account/orders/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[600px] rounded-[var(--radius-card)]" />}>
      <OrderDetails params={params} />
    </Suspense>
  );
}
