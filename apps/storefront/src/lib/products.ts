import type { Product } from '@/lib/types';

/** Products that can go straight into the cart (a single option). Safe on server and client. */
export function isQuickAdd(product: Product): boolean {
  return product.inStock && Boolean(product.defaultVariantId) && product.sizes.length <= 1 && product.colours.length <= 1;
}
