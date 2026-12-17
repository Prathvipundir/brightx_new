import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { ProductGallery } from '@/components/product/product-gallery';
import { FrequentlyBoughtTogether, Reviews } from '@/components/product/product-extras';
import { ProductRail } from '@/components/product/product-rail';
import { PurchasePanel } from '@/components/product/purchase-panel';
import { TextLink } from '@/components/ui/button';
import { Breadcrumbs, Container, SectionHeading, Skeleton } from '@/components/ui/primitives';
import { Accordion, Tabs } from '@/components/ui/interactive';
import {
  getAllProducts,
  getBrand,
  getCategory,
  getProduct,
  getProductStructuredData,
  getPublicConfig,
  getReviews,
} from '@/lib/api/catalog';
import { isQuickAdd } from '@/lib/products';
import { jsonLd } from '@/lib/json-ld';
import { pageMetadata } from '@/lib/seo';
import { formatINR } from '@/lib/utils';

export async function generateStaticParams() {
  const products = await getAllProducts();
  return products.map((product) => ({ slug: product.slug }));
}

export async function generateMetadata({ params }: PageProps<'/products/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) return { title: 'Product not found', robots: { index: false } };
  return pageMetadata(`/products/${slug}`, {
    title: product.seoTitle ?? `${product.name} by ${product.brandName}`,
    description: product.seoDescription ?? product.description,
  });
}

// params are read inside Suspense so every link to this route shares one prefetched shell.
export default function ProductPage({ params }: PageProps<'/products/[slug]'>) {
  return (
    <Suspense fallback={<ProductPageFallback />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

function ProductPageFallback() {
  return (
    <Container className="py-10">
      <Skeleton className="mb-10 h-[340px] md:h-[440px]" />
      <div className="grid gap-10 lg:grid-cols-2">
        <Skeleton className="aspect-[4/5]" />
        <Skeleton className="h-[520px]" />
      </div>
    </Container>
  );
}

async function ProductContent({ params }: Pick<PageProps<'/products/[slug]'>, 'params'>) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();
  const [category, brand, reviews, structured, config] = await Promise.all([
    getCategory(product.category),
    getBrand(product.brand),
    getReviews(product.slug),
    getProductStructuredData(product.slug),
    getPublicConfig(),
  ]);
  const related = product.related;
  // Bundle only single-option items, so the whole set can go straight into the bag.
  const singleVariant = product.variants.length === 1 ? product.variants[0]! : null;
  const bundle = singleVariant && singleVariant.available > 0 ? related.filter(isQuickAdd).slice(0, 2) : [];
  const usage = product.specs.find((spec) => /how to use|usage|care/i.test(spec.label))?.value;

  return (
    <>
      {structured && (
        <>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured.product) }} />
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured.breadcrumb) }} />
        </>
      )}
      <Container className="pt-6 pb-8">
        <Breadcrumbs
          items={[
            { label: product.categoryName, href: `/category/${product.category}` },
            ...(product.subcategory
              ? [
                  {
                    label: product.subcategory,
                    href: `/category/${product.category}?sub=${encodeURIComponent(product.subcategory)}`,
                  },
                ]
              : []),
            { label: product.name },
          ]}
        />
      </Container>

      <Container className="grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-16 xl:gap-24">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <ProductGallery images={product.images} name={product.name} />
        </div>
        <div className="lg:py-4">
          <PurchasePanel product={product} brand={brand} config={config} />
          <Accordion
            className="mt-10"
            defaultOpen={usage ? 'usage' : product.highlights.length ? 'details' : 'delivery'}
            items={[
              ...(usage ? [{ id: 'usage', title: 'How to use', content: <p className="whitespace-pre-line">{usage}</p> }] : []),
              ...(product.highlights.length
                ? [
              {
                id: 'details',
                title: 'Key information',
                content: (
                  <ul className="marker:text-subtle list-disc space-y-1.5 pl-5">
                    {product.highlights.map((highlight) => (
                      <li key={highlight}>{highlight}</li>
                    ))}
                  </ul>
                ),
              },
                  ]
                : []),
              {
                id: 'delivery',
                title: 'Delivery & returns',
                content: (
                  <p>
                    {config.freeShippingThreshold > 0
                      ? `Free delivery on orders over ${formatINR(config.freeShippingThreshold)}; `
                      : 'Free delivery; '}
                    enter your PIN code above for an estimated delivery date.
                    {config.expressShippingFee > 0 &&
                      ` Express delivery (${formatINR(config.expressShippingFee)}) is offered at checkout where your PIN code supports it.`}
                    {config.returnWindowDays > 0 &&
                      ` Returns are accepted within ${config.returnWindowDays} days of delivery.`}
                  </p>
                ),
              },
            ]}
          />
        </div>
      </Container>

      {/* Description / specifications / reviews */}
      <Container className="mt-24 md:mt-32">
        <Tabs
          tabs={[
            {
              id: 'description',
              label: 'Description',
              content: (
                <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-24">
                  <div>
                    <p className="text-ink-soft text-base leading-8 whitespace-pre-line">
                      {product.description}
                    </p>
                  </div>
                  <ul className="space-y-6">
                    {product.highlights.slice(0, 4).map((highlight) => (
                      <li key={highlight} className="flex gap-4">
                        <Sparkles className="text-clay mt-0.5 size-5 shrink-0" strokeWidth={1.5} />
                        <p className="text-muted text-sm">{highlight}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ),
            },
            {
              id: 'specs',
              label: 'Specifications',
              content: (
                <dl className="grid max-w-4xl gap-x-16 sm:grid-cols-2">
                  {[
                    { label: 'Brand', value: product.brandName },
                    ...(singleVariant ? [{ label: 'SKU', value: singleVariant.sku }] : []),
                    ...product.specs,
                  ].map((spec) => (
                    <div
                      key={spec.label}
                      className="border-line flex justify-between gap-6 border-b py-4 text-sm"
                    >
                      <dt className="text-muted">{spec.label}</dt>
                      <dd className="text-right">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              ),
            },
            {
              id: 'reviews',
              label: `Reviews (${reviews.summary.count.toLocaleString('en-IN')})`,
              content: (
                <Reviews
                  product={product}
                  initialReviews={reviews.reviews}
                  initialSummary={reviews.summary}
                  initialTotal={reviews.total}
                />
              ),
            },
          ]}
        />
      </Container>

      {bundle.length > 0 && (
        <Container className="mt-24 md:mt-32">
          <SectionHeading title="Frequently bought together" />
          <FrequentlyBoughtTogether product={product} variantId={singleVariant?.id ?? null} extras={bundle} />
        </Container>
      )}

      {related.length > 0 && (
      <Container className="mt-24 mb-24 md:mt-32 md:mb-32">
        <SectionHeading
          eyebrow="More from BrightX"
          title="You may also like"
          action={
            category ? <TextLink href={`/category/${category.slug}`}>Shop {category.name}</TextLink> : undefined
          }
        />
        <ProductRail products={related} />
      </Container>
      )}
      <div className="h-16 lg:hidden" aria-hidden />
    </>
  );
}
