import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OrderConfirmation } from './order-confirmation';
import { Container, Skeleton } from '@/components/ui/primitives';

export const metadata: Metadata = { title: 'Order confirmed', robots: { index: false } };

export default function CheckoutSuccessPage() {
  return (
    <Container className="max-w-4xl py-16 md:py-24">
      <Suspense fallback={<Skeleton className="h-[480px]" />}>
        <OrderConfirmation />
      </Suspense>
    </Container>
  );
}
