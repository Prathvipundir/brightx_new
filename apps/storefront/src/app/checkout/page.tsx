import type { Metadata } from 'next';
import { CheckoutView } from './checkout-view';
import { Container } from '@/components/ui/primitives';
import { getPublicConfig } from '@/lib/api/catalog';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

export default async function CheckoutPage() {
  const config = await getPublicConfig();
  return (
    <Container className="pt-8 pb-24 md:pt-12">
      <CheckoutView config={config} />
    </Container>
  );
}
