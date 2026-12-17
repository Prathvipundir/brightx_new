import { Suspense } from 'react';
import { TrackOrder } from './track-order';
import { Breadcrumbs, Container, PageHeader, Skeleton } from '@/components/ui/primitives';

export const metadata = {
  title: 'Track your order',
  description: 'Track your BrightX order with your order number and email.',
};

export default function TrackOrderPage() {
  return (
    <Container className="pb-24">
      <PageHeader
        eyebrow="Order tracking"
        title="Where’s my order?"
        description="Enter your order number and the email you used at checkout. You’ll find both in your confirmation email."
      >
        <Breadcrumbs items={[{ label: 'Track order' }]} />
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-72" />}>
        <TrackOrder />
      </Suspense>
    </Container>
  );
}
