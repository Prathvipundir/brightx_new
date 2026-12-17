import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SearchResults } from './search-results';
import { ListingSkeleton } from '@/components/product/product-listing';
import { Container } from '@/components/ui/primitives';
import { getCategories, getProducts } from '@/lib/api/catalog';

export const metadata: Metadata = {
  title: 'Search',
  robots: { index: false },
};

export default async function SearchPage() {
  const [bestsellers, categories] = await Promise.all([getProducts({ tag: 'bestseller', pageSize: 8 }), getCategories()]);
  const popularTerms = [...new Set(categories.flatMap((category) => category.subcategories.slice(0, 1)))].slice(0, 8);
  return (
    <Container className="pb-24">
      <Suspense
        fallback={
          <div className="pt-12">
            <div className="skeleton mb-12 h-16 w-2/3" />
            <ListingSkeleton />
          </div>
        }
      >
        <SearchResults bestsellers={bestsellers.items} popularTerms={popularTerms} />
      </Suspense>
    </Container>
  );
}
