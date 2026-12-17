import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Container, Eyebrow } from '@/components/ui/primitives';
import { getCategories } from '@/lib/api/catalog';

export default async function NotFound() {
  const categories = (await getCategories().catch(() => [])).filter((category) => category.productCount > 0);
  return (
    <Container className="flex min-h-[70vh] flex-col items-center justify-center py-24 text-center">
      <Eyebrow>Error 404</Eyebrow>
      <h1 className="font-display text-display-lg mt-6">We couldn’t find that page</h1>
      <p className="text-muted mt-4 max-w-md text-[15px] leading-7">
        The link may be out of date, or the product may no longer be available. Try one of
        these instead.
      </p>
      <div className="mt-10 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/">Back to home</ButtonLink>
        <ButtonLink href="/products" variant="secondary">
          Shop all products
        </ButtonLink>
      </div>
      <nav
        aria-label="Categories"
        className="text-muted mt-14 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm"
      >
        {categories.map((category) => (
          <Link
            key={category.slug}
            href={`/category/${category.slug}`}
            className="hover:text-forest hover:underline hover:underline-offset-4"
          >
            {category.name}
          </Link>
        ))}
      </nav>
    </Container>
  );
}
