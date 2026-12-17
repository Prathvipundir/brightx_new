import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { Breadcrumbs, Container, PageHeader } from '@/components/ui/primitives';
import { Reveal } from '@/components/ui/interactive';
import { getBrands } from '@/lib/api/catalog';
import { pageMetadata } from '@/lib/seo';

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata('/brands', {
    title: 'Brands',
    description: 'The independent makers behind the store.',
  });
}

export default async function BrandsPage() {
  const brands = (await getBrands()).filter((brand) => brand.productCount > 0);
  const sorted = [...brands].sort((a, b) => a.name.localeCompare(b.name));
  const letters = [...new Set(sorted.map((brand) => brand.name[0]!.toUpperCase()))];

  return (
    <Container className="pb-24">
      <PageHeader
        eyebrow={`${brands.length} makers`}
        title="Our brands"
        description="The brands we sell."
      >
        <Breadcrumbs items={[{ label: 'Brands' }]} />
      </PageHeader>

      <nav
        aria-label="Jump to letter"
        className="border-line mb-12 flex flex-wrap gap-2 border-y py-4"
      >
        {letters.map((letter) => (
          <a
            key={letter}
            href={`#letter-${letter}`}
            className="ring-line hover:bg-ink hover:text-ivory hover:ring-ink grid size-9 place-items-center text-sm ring-1 transition-colors"
          >
            {letter}
          </a>
        ))}
      </nav>

      <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((brand, index) => {
          const firstOfLetter =
            sorted.findIndex((item) => item.name[0] === brand.name[0]) === index;
          return (
            <Reveal key={brand.slug} delay={(index % 3) * 100} as="article">
              <div
                id={firstOfLetter ? `letter-${brand.name[0]!.toUpperCase()}` : undefined}
                className="scroll-mt-32"
              >
                <Link href={`/brands/${brand.slug}`} className="group block">
                  <div className="bg-sand relative aspect-[4/3] overflow-hidden">
                    {brand.image && (
                      <Image
                        src={brand.image}
                        alt=""
                        fill
                        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                        className="ease-premium object-cover transition-transform duration-[1.2s] group-hover:scale-105"
                      />
                    )}
                    <span className="bg-paper/90 absolute top-4 left-4 px-3 py-1 text-[10px] tracking-[0.14em] uppercase backdrop-blur">
                      {brand.productCount} {brand.productCount === 1 ? 'product' : 'products'}
                    </span>
                  </div>
                  <div className="mt-5 flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display group-hover:text-clay text-3xl transition-colors">
                        {brand.name}
                      </h2>
                      <p className="text-muted mt-1 text-xs tracking-[0.12em] uppercase">
                        {[brand.origin, brand.founded ? `Est. ${brand.founded}` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <ArrowUpRight className="mt-2 size-5 shrink-0 transition-transform duration-500 group-hover:translate-x-1 group-hover:-translate-y-1" />
                  </div>
                  <p className="text-muted mt-3 line-clamp-2 text-sm leading-6">{brand.story}</p>
                </Link>
              </div>
            </Reveal>
          );
        })}
      </div>
    </Container>
  );
}
