import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ListingSkeleton, ProductListing } from '@/components/product/product-listing';
import { Breadcrumbs, Container, Eyebrow, Skeleton } from '@/components/ui/primitives';
import { getAllProducts, getBrand, getBrands } from '@/lib/api/catalog';
import { pageMetadata } from '@/lib/seo';

export async function generateStaticParams() {
  const brands = await getBrands();
  return brands.map((brand) => ({ slug: brand.slug }));
}

export async function generateMetadata({ params }: PageProps<'/brands/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const brand = await getBrand(slug);
  if (!brand) return { title: 'Brand not found', robots: { index: false } };
  return pageMetadata(`/brands/${slug}`, { title: brand.name, description: brand.story || brand.tagline });
}

// params are read inside Suspense so every link to this route shares one prefetched shell.
export default function BrandPage({ params }: PageProps<'/brands/[slug]'>) {
  return (
    <Suspense fallback={<BrandPageFallback />}>
      <BrandContent params={params} />
    </Suspense>
  );
}

function BrandPageFallback() {
  return (
    <Container className="py-10">
      <Skeleton className="mb-10 h-[340px] md:h-[440px]" />
      <ListingSkeleton />
    </Container>
  );
}

async function BrandContent({ params }: Pick<PageProps<'/brands/[slug]'>, 'params'>) {
  const { slug } = await params;
  const brand = await getBrand(slug);
  if (!brand) notFound();
  const items = await getAllProducts({ brand: [brand.slug] });
  const rated = items.filter((item) => item.reviewCount > 0);
  const avgRating = rated.length ? rated.reduce((sum, item) => sum + item.rating, 0) / rated.length : null;

  return (
    <>
      <Container className="pt-8">
        <Breadcrumbs items={[{ label: 'Brands', href: '/brands' }, { label: brand.name }]} />
      </Container>
      <Container className="grid items-center gap-10 py-10 md:py-14 lg:grid-cols-2 lg:gap-20">
        <div className="animate-fade-up">
          <Eyebrow>{[brand.origin, brand.founded ? `Since ${brand.founded}` : null].filter(Boolean).join(' · ')}</Eyebrow>
          <h1 className="font-display text-display-lg mt-5">{brand.name}</h1>
          {brand.tagline && <p className="font-display text-muted mt-3 text-2xl italic">{brand.tagline}</p>}
          {brand.story && <p className="text-ink-soft mt-6 max-w-lg text-[15px] leading-7">{brand.story}</p>}
          <dl className="border-line mt-10 grid max-w-md grid-cols-3 gap-6 border-t pt-6">
            <div>
              <dt className="text-muted text-[11px] tracking-[0.14em] uppercase">Pieces</dt>
              <dd className="font-display mt-1 text-3xl">{items.length}</dd>
            </div>
            {avgRating !== null && (
              <div>
                <dt className="text-muted text-[11px] tracking-[0.14em] uppercase">Rating</dt>
                <dd className="font-display mt-1 text-3xl">{avgRating.toFixed(1)}★</dd>
              </div>
            )}
            {brand.founded && (
              <div>
                <dt className="text-muted text-[11px] tracking-[0.14em] uppercase">Founded</dt>
                <dd className="font-display mt-1 text-3xl">{brand.founded}</dd>
              </div>
            )}
          </dl>
        </div>
        <div className="animate-fade-in bg-sand relative aspect-[4/3] overflow-hidden lg:aspect-[5/4]">
          {brand.image && (
            <Image src={brand.image} alt="" fill priority sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
          )}
        </div>
      </Container>
      <Container className="border-line border-t pt-10 pb-24">
        <Suspense fallback={<ListingSkeleton />}>
          <ProductListing products={items} facets={['category', 'subcategory']} />
        </Suspense>
      </Container>
    </>
  );
}
