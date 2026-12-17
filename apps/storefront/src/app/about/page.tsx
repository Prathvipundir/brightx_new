import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Mail, MapPin, Phone } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { Reveal } from '@/components/ui/interactive';
import { Container, Eyebrow } from '@/components/ui/primitives';
import { getCategories, getPublicConfig } from '@/lib/api/catalog';
import { editorial, photo } from '@/lib/images';
import { pageMetadata } from '@/lib/seo';

export function generateMetadata() {
  return pageMetadata('/about', {
    title: 'About BrightX',
    description: 'BrightX makes everyday home cleaning and hygiene essentials: floor cleaners, toilet cleaner, phenyl, dish wash, liquid detergent and surface cleaner.',
  });
}

export default async function AboutPage() {
  const [categories, config] = await Promise.all([getCategories(), getPublicConfig()]);
  const ranges = categories.filter((category) => category.productCount > 0);
  const productCount = ranges.reduce((sum, category) => sum + category.productCount, 0);

  return (
    <>
      <section className="bg-mint-soft/60">
        <Container className="grid items-center gap-10 py-14 md:grid-cols-2 md:gap-16 md:py-24">
          <div>
            <Eyebrow>About BrightX</Eyebrow>
            <h1 className="font-display text-display-lg mt-5 max-w-xl">A cleaner home. A brighter everyday.</h1>
            <p className="text-muted mt-6 max-w-lg text-[15px] leading-7">
              BrightX makes the cleaning essentials a home reaches for every day — for floors,
              bathrooms, kitchens and laundry — in fragrances you’ll enjoy and pack sizes that suit
              how you clean.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/products">Shop all products</ButtonLink>
              <ButtonLink href="/contact" variant="secondary">
                Contact us
              </ButtonLink>
            </div>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-[var(--radius-card)] shadow-soft">
            <Image
              src={photo(editorial.livingRoom, { ar: '4:3' })}
              alt="A bright, tidy living room"
              fill
              priority
              sizes="(min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
          </div>
        </Container>
      </section>

      <Container className="py-16 md:py-24">
        <div className="grid gap-10 md:grid-cols-[1fr_1.4fr] md:gap-20">
          <div>
            <Eyebrow>Our range</Eyebrow>
            <p className="font-display text-display-sm mt-4">
              {productCount} products across {ranges.length} categories
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {ranges.map((category, index) => (
              <Reveal as="li" key={category.slug} delay={index * 60}>
                <Link
                  href={`/category/${category.slug}`}
                  className="group bg-paper ring-line hover:ring-forest flex items-center justify-between rounded-2xl p-5 ring-1 transition-shadow hover:shadow-soft"
                >
                  <span>
                    <span className="block font-medium">{category.name}</span>
                    <span className="text-muted text-xs">
                      {category.productCount} {category.productCount === 1 ? 'product' : 'products'}
                    </span>
                  </span>
                  <ArrowRight className="text-forest size-4 transition-transform group-hover:translate-x-1" />
                </Link>
              </Reveal>
            ))}
          </ul>
        </div>
      </Container>

      <section className="bg-forest text-ivory">
        <Container className="grid gap-10 py-16 md:grid-cols-3 md:py-20">
          <div className="md:col-span-1">
            <Eyebrow className="text-mint!">Get in touch</Eyebrow>
            <p className="font-display mt-4 text-3xl">{config.legalName || config.storeName}</p>
          </div>
          <ul className="text-ivory/85 space-y-4 text-sm md:col-span-2">
            {config.address && (
              <li className="flex gap-3">
                <MapPin className="text-mint mt-0.5 size-4 shrink-0" /> {config.address}
              </li>
            )}
            {config.supportPhone && (
              <li className="flex gap-3">
                <Phone className="text-mint mt-0.5 size-4 shrink-0" />
                <a href={`tel:${config.supportPhone.replace(/\s/g, '')}`} className="hover:underline">
                  {config.supportPhone}
                </a>
              </li>
            )}
            <li className="flex gap-3">
              <Mail className="text-mint mt-0.5 size-4 shrink-0" />
              <a href={`mailto:${config.supportEmail}`} className="hover:underline">
                {config.supportEmail}
              </a>
            </li>
          </ul>
        </Container>
      </section>
    </>
  );
}
