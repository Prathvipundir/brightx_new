import type { Metadata } from 'next';
import { WishlistView } from './wishlist-view';
import { Breadcrumbs, Container, PageHeader } from '@/components/ui/primitives';

export const metadata: Metadata = { title: 'Wishlist', robots: { index: false } };

export default function WishlistPage() {
  return (
    <Container className="pb-24">
      <PageHeader eyebrow="Saved for later" title="Your wishlist">
        <Breadcrumbs items={[{ label: 'Wishlist' }]} />
      </PageHeader>
      <WishlistView />
    </Container>
  );
}
