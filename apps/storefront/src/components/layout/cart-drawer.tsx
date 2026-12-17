'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback } from 'react';
import { ShoppingBag, Truck, X } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { QuantityStepper, useOverlay } from '@/components/ui/interactive';
import { useProductList } from '@/lib/api/browser';
import { isQuickAdd } from '@/lib/products';
import { useShop } from '@/lib/store';
import type { Product, PublicConfig } from '@/lib/types';
import { cn, formatINR } from '@/lib/utils';

export function FreeShippingProgress({ amount, subtotal }: { amount: number; subtotal: number }) {
  const progress = Math.min(100, (subtotal / (subtotal + amount || 1)) * 100);
  return (
    <div>
      <p className="text-ink-soft flex items-center gap-2 text-xs">
        <Truck className="size-4 shrink-0" />
        {amount > 0 ? (
          <span>
            You are <strong>{formatINR(amount)}</strong> away from free shipping
          </span>
        ) : (
          <span className="text-success">Your order ships free</span>
        )}
      </p>
      <div className="bg-line mt-3 h-[3px]">
        <div
          className={cn(
            'ease-premium h-full transition-all duration-700',
            amount > 0 ? 'bg-clay' : 'bg-success',
          )}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}

export function CartDrawer({ config }: { config: PublicConfig }) {
  const open = useShop((state) => state.cartOpen);
  const setOpen = useShop((state) => state.setCartOpen);
  const cart = useShop((state) => state.cart);
  const updateQuantity = useShop((state) => state.updateQuantity);
  const remove = useShop((state) => state.removeFromCart);
  const close = useCallback(() => setOpen(false), [setOpen]);
  useOverlay(open, close);
  const bestsellers = useProductList({ tag: 'bestseller', inStock: true, pageSize: 12 }, open);

  if (!open) return null;
  const lines = cart?.items ?? [];
  const totals = cart?.totals;
  const suggestions = (bestsellers ?? [])
    .filter((product) => isQuickAdd(product) && !lines.some((item) => item.product.id === product.id))
    .slice(0, 3);

  return (
    <div className="fixed inset-0 z-[65]" role="dialog" aria-modal aria-label="Shopping cart">
      <button
        type="button"
        className="animate-fade-in bg-ink/40 absolute inset-0 backdrop-blur-[2px]"
        onClick={close}
        aria-label="Close cart"
      />
      <aside className="animate-slide-in-right bg-ivory shadow-drawer absolute inset-y-0 right-0 flex w-full max-w-md flex-col">
        <div className="border-line flex items-center justify-between border-b px-6 py-5">
          <p className="font-display text-3xl">
            Your cart{' '}
            <span className="text-muted align-top font-sans text-sm">({totals?.itemCount ?? 0})</span>
          </p>
          <button type="button" onClick={close} className="-mr-2 p-2" aria-label="Close cart">
            <X className="size-5" />
          </button>
        </div>

        {!totals || lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <div className="bg-sand grid size-16 place-items-center rounded-full">
              <ShoppingBag className="size-6" strokeWidth={1.5} />
            </div>
            <p className="font-display mt-6 text-3xl">Your cart is empty</p>
            <p className="text-muted mt-2 text-sm">Browse our home care essentials.</p>
            <ButtonLink href="/products" onClick={close} className="mt-8">
              Start shopping
            </ButtonLink>
          </div>
        ) : (
          <>
            <div className="border-line border-b px-6 py-4">
              <FreeShippingProgress
                amount={totals.amountToFreeShipping}
                subtotal={totals.subtotal}
              />
            </div>
            <div className="flex-1 overflow-y-auto px-6">
              <ul className="divide-line divide-y">
                {lines.map((line) => (
                  <li key={line.id} className="animate-fade-in flex gap-4 py-5">
                    <Link
                      href={`/products/${line.product.slug}`}
                      onClick={close}
                      className="bg-sand relative h-28 w-22 shrink-0 overflow-hidden"
                    >
                      <Image
                        src={line.product.image}
                        alt={line.product.name}
                        fill
                        sizes="88px"
                        className="object-cover"
                      />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-muted text-[10px] tracking-[0.14em] uppercase">
                            {line.product.brand}
                          </p>
                          <Link
                            href={`/products/${line.product.slug}`}
                            onClick={close}
                            className="mt-1 block truncate text-sm hover:underline"
                          >
                            {line.product.name}
                          </Link>
                          <p className="text-muted mt-1 text-xs">
                            {[line.colour, line.size].filter(Boolean).join(' · ')}
                          </p>
                          {line.issue && <p className="text-danger mt-1 text-xs">{line.issue}</p>}
                        </div>
                        <p className="text-sm">{formatINR(line.lineTotal)}</p>
                      </div>
                      <div className="mt-auto flex items-center justify-between pt-3">
                        <QuantityStepper
                          size="sm"
                          value={line.quantity}
                          max={Math.max(line.quantity, Math.min(line.available, config.maxQuantityPerItem))}
                          onChange={(value) => void updateQuantity(line.id, value)}
                        />
                        <button
                          type="button"
                          onClick={() => void remove(line.id)}
                          className="text-muted hover:text-ink text-xs underline underline-offset-4"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {suggestions.length > 0 && (
                <div className="border-line border-t py-6">
                  <p className="text-eyebrow text-muted mb-4 uppercase">You may also need</p>
                  <div className="grid grid-cols-3 gap-3">
                    {suggestions.map((product) => (
                      <SuggestionCard key={product.id} product={product} />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="border-line bg-paper border-t px-6 py-5">
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted">Subtotal</span>
                  <span>{formatINR(totals.subtotal)}</span>
                </div>
                {totals.couponDiscount > 0 && (
                  <div className="text-success flex justify-between">
                    <span>Discount ({totals.couponCode})</span>
                    <span>−{formatINR(totals.couponDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted">Shipping</span>
                  <span>{totals.shipping === 0 ? 'Free' : formatINR(totals.shipping)}</span>
                </div>
              </div>
              <div className="border-line mt-3 flex items-baseline justify-between border-t pt-3">
                <span className="text-sm font-medium">Total</span>
                <span className="font-display text-2xl">{formatINR(totals.grandTotal)}</span>
              </div>
              {totals.savings > 0 && (
                <p className="text-success mt-1 text-right text-xs">
                  You save {formatINR(totals.savings)}
                </p>
              )}
              <div className="mt-4 grid grid-cols-2 gap-3">
                <ButtonLink href="/cart" variant="secondary" onClick={close}>
                  View bag
                </ButtonLink>
                <ButtonLink href="/checkout" onClick={close}>
                  Checkout
                </ButtonLink>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

function SuggestionCard({ product }: { product: Product }) {
  const addToCart = useShop((state) => state.addToCart);
  return (
    <div className="group">
      <div className="bg-sand relative aspect-[4/5] overflow-hidden">
        <Image
          src={product.images[0]!}
          alt={product.name}
          fill
          sizes="120px"
          className="object-cover transition-transform duration-700 group-hover:scale-105"
        />
        <button
          type="button"
          onClick={() =>
            void addToCart({ variantId: product.defaultVariantId!, name: product.name, image: product.images[0] })
          }
          className="bg-paper/95 absolute inset-x-1.5 bottom-1.5 py-1.5 text-[10px] tracking-[0.12em] uppercase opacity-0 transition-opacity group-hover:opacity-100 max-lg:opacity-100"
        >
          + Add
        </button>
      </div>
      <p className="mt-2 truncate text-xs">{product.name}</p>
      <p className="text-muted text-xs">{formatINR(product.price)}</p>
    </div>
  );
}
