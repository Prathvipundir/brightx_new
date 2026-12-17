import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ListingSkeleton, ProductListing } from '@/components/product/product-listing';
import { Breadcrumbs, Container, Eyebrow, Skeleton } from '@/components/ui/primitives';
import { getAllProducts, getCategories, getCategory, getCategoryBreadcrumb } from '@/lib/api/catalog';
import { jsonLd } from '@/lib/json-ld';
import { pageMetadata } from '@/lib/seo';
import { cn } from '@/lib/utils';

export async function generateStaticParams() {
  const categories = await getCategories();
  return categories.map((category) => ({ slug: category.slug }));
}

export async function generateMetadata({ params }: PageProps<'/category/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (!category) return { title: 'Category not found', robots: { index: false } };
  return pageMetadata(`/category/${slug}`, {
    title: category.seoTitle ?? category.name,
    description: category.seoDescription ?? category.description,
  });
}

// params are read inside Suspense so every link to this route shares one prefetched shell.
export default function CategoryPage({ params }: PageProps<'/category/[slug]'>) {
  return (
    <Suspense fallback={<CategoryPageFallback />}>
      <CategoryContent params={params} />
    </Suspense>
  );
}

function CategoryPageFallback() {
  return (
    <Container className="py-10">
      <Skeleton className="mb-10 h-[340px] md:h-[440px]" />
      <ListingSkeleton />
    </Container>
  );
}

async function CategoryContent({ params }: Pick<PageProps<'/category/[slug]'>, 'params'>) {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (!category) notFound();
  const [items, categories, breadcrumb] = await Promise.all([
    getAllProducts({ category: category.slug }),
    getCategories(),
    getCategoryBreadcrumb(category.slug),
  ]);

  return (
    <>
      {breadcrumb && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumb) }} />
      )}
      <section className="bg-ink text-ivory relative overflow-hidden">
        {category.image && (
          <Image src={category.image} alt="" fill priority sizes="100vw" className="object-cover opacity-55" />
        )}
        <div className="from-ink/80 via-ink/40 absolute inset-0 bg-gradient-to-r to-transparent" />
        <Container className="relative flex min-h-[340px] flex-col justify-between py-8 md:min-h-[440px] md:py-10">
          <div className="[&_a]:text-ivory/70 [&_a:hover]:text-ivory [&_li]:text-ivory/70 [&_span]:text-ivory">
            <Breadcrumbs items={[{ label: 'Shop', href: '/products' }, { label: category.name }]} />
          </div>
          <div className="animate-fade-up max-w-xl">
            {category.tagline && <Eyebrow className="text-ivory/70!">{category.tagline}</Eyebrow>}
            <h1 className="font-display text-display-lg mt-4">{category.name}</h1>
            <p className="text-ivory/80 mt-4 text-[15px] leading-7">{category.description}</p>
          </div>
        </Container>
      </section>

      <Container className="pt-8 pb-24">
        <nav
          aria-label="Categories"
          className="-mx-5 mb-10 flex scrollbar-none gap-2 overflow-x-auto px-5 sm:mx-0 sm:px-0"
        >
          {categories.filter((item) => item.productCount > 0).map((item) => (
            <Link
              key={item.slug}
              href={`/category/${item.slug}`}
              className={cn(
                'flex h-9 shrink-0 items-center rounded-full px-4 text-xs tracking-[0.1em] uppercase ring-1 transition-colors',
                item.slug === category.slug
                  ? 'bg-ink text-ivory ring-ink'
                  : 'ring-line hover:ring-ink',
              )}
              aria-current={item.slug === category.slug ? 'page' : undefined}
            >
              {item.name}
            </Link>
          ))}
        </nav>
        <Suspense fallback={<ListingSkeleton />}>
          <ProductListing products={items} facets={['subcategory', 'brand']} />
        </Suspense>
      </Container>
    </>
  );
}
