import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListingSkeleton, ProductListing } from '@/components/product/product-listing';
import { Breadcrumbs, Container, PageHeader } from '@/components/ui/primitives';
import { getAllProducts } from '@/lib/api/catalog';
import { pageMetadata } from '@/lib/seo';

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata('/products', {
    title: 'All Products',
    description: 'Shop every BrightX product: floor cleaners, toilet cleaner, phenyl, dish wash, liquid detergent and surface cleaner.',
  });
}

export default async function ProductsPage() {
  const products = await getAllProducts();
  return (
    <Container className="pb-24">
      <PageHeader
        eyebrow={`${products.length} products`}
        title="Shop all"
        description="Every BrightX product in one place. Filter by category, fragrance or price."
      >
        <Breadcrumbs items={[{ label: 'All products' }]} />
      </PageHeader>
      <Suspense fallback={<ListingSkeleton />}>
        <ProductListing products={products} />
      </Suspense>
    </Container>
  );
}
