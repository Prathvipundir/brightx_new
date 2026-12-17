import type { Metadata } from 'next';
import { CartView } from './cart-view';
import { Breadcrumbs, Container, PageHeader } from '@/components/ui/primitives';
import { getPublicConfig } from '@/lib/api/catalog';

export const metadata: Metadata = { title: 'Your cart', robots: { index: false } };

export default async function CartPage() {
  const config = await getPublicConfig();
  return (
    <Container className="pb-24">
      <PageHeader title="Your cart">
        <Breadcrumbs items={[{ label: 'Cart' }]} />
      </PageHeader>
      <CartView config={config} />
    </Container>
  );
}
