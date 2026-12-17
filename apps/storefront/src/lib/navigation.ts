import type { Category } from './types';

export interface NavItem {
  label: string;
  href: string;
  /** Category tiles shown in the desktop dropdown and the mobile menu. */
  categories?: { name: string; href: string; image: string; count: number }[];
}

/** Main navigation: Home, Shop All, Categories, About BrightX, Contact (pure). */
export function buildNavigation(categories: Category[]): NavItem[] {
  const menu = categories.filter((category) => category.productCount > 0);
  return [
    { label: 'Home', href: '/' },
    { label: 'Shop All', href: '/products' },
    {
      label: 'Categories',
      href: '/products',
      categories: menu.map((category) => ({
        name: category.name,
        href: `/category/${category.slug}`,
        image: category.image,
        count: category.productCount,
      })),
    },
    { label: 'About BrightX', href: '/about' },
    { label: 'Contact', href: '/contact' },
  ];
}
