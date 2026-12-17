'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Check,
  MapPin,
  PackageCheck,
  RotateCcw,
  Ruler,
  Share2,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { WishlistButton } from './product-card';
import { Button } from '@/components/ui/button';
import { Badge, Price, Rating } from '@/components/ui/primitives';
import { Modal, QuantityStepper } from '@/components/ui/interactive';
import { apiGet, errorMessage } from '@/lib/api/http';
import { useShop } from '@/lib/store';
import type { Brand, ProductDetail, PublicConfig, Variant } from '@/lib/types';
import { addBusinessDays, cn, discountPercent, formatDate, formatINR } from '@/lib/utils';

const APPAREL = ['women', 'men'];

export function PurchasePanel({
  product,
  brand,
  config,
}: {
  product: ProductDetail;
  brand: Brand | null;
  config: PublicConfig;
}) {
  const router = useRouter();
  const addToCart = useShop((state) => state.addToCart);
  const setCartOpen = useShop((state) => state.setCartOpen);
  const toast = useShop((state) => state.toast);

  const colours = product.colours;
  const firstAvailable = product.variants.find((variant) => variant.available > 0) ?? product.variants[0];
  const [colour, setColour] = useState<string | null>(firstAvailable?.colour ?? null);
  const sizes = product.sizes;
  const [size, setSize] = useState<string | null>(sizes.length === 1 ? sizes[0]! : null);
  const [quantity, setQuantity] = useState(1);
  const [sizeError, setSizeError] = useState(false);
  const [sizeGuide, setSizeGuide] = useState(false);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);

  const inColour = useMemo(
    () => product.variants.filter((variant) => !colour || variant.colour === colour),
    [product.variants, colour],
  );
  const unavailableSizes = useMemo(
    () => sizes.filter((option) => !inColour.some((variant) => variant.size === option && variant.available > 0)),
    [sizes, inColour],
  );
  const selected: Variant | undefined =
    sizes.length === 0 ? inColour[0] : inColour.find((variant) => variant.size === size);
  const display = selected ?? inColour[0] ?? product.variants[0];
  const price = display?.price ?? product.price;
  const mrp = display?.mrp ?? product.mrp;
  const stock = selected ? selected.available : inColour.reduce((sum, variant) => sum + variant.available, 0);
  const soldOut = stock <= 0;
  const off = discountPercent(mrp, price);
  const maxQuantity = Math.max(1, Math.min(stock, config.maxQuantityPerItem));

  function validate(): Variant | null {
    if (sizes.length > 1 && !size) {
      setSizeError(true);
      document.getElementById('size-picker')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return null;
    }
    if (!selected || selected.available <= 0) {
      toast({ title: 'This option is sold out', description: 'Please choose another.', tone: 'error' });
      return null;
    }
    return selected;
  }

  async function add(): Promise<boolean> {
    const variant = validate();
    if (!variant) return false;
    setBusy(true);
    const ok = await addToCart({ variantId: variant.id, quantity: Math.min(quantity, maxQuantity) });
    setBusy(false);
    return ok;
  }

  async function handleAdd() {
    if (await add()) {
      setAdded(true);
      setCartOpen(true);
      setTimeout(() => setAdded(false), 2000);
    }
  }

  async function handleBuyNow() {
    if (await add()) {
      setCartOpen(false);
      router.push('/checkout');
    }
  }

  async function handleShare() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: 'Link copied', description: 'Share it with someone who would love it.' });
    } catch {
      // The user dismissed the share sheet.
    }
  }

  return (
    <div className="flex flex-col">
      <div className="flex items-start justify-between gap-4">
        <Link
          href={`/brands/${product.brand}`}
          className="text-muted hover:text-ink text-xs tracking-[0.18em] uppercase transition-colors"
        >
          {product.brandName}
        </Link>
        <button
          type="button"
          onClick={() => void handleShare()}
          className="text-muted hover:text-ink -mt-1 p-1"
          aria-label="Share"
        >
          <Share2 className="size-4" />
        </button>
      </div>
      <h1 className="font-display text-display-sm mt-3 text-balance">{product.name}</h1>
      {product.reviewCount > 0 && (
        <a href="#reviews" className="mt-4 self-start">
          <Rating value={product.rating} count={product.reviewCount} size="md" />
        </a>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Price price={price} mrp={mrp} size="lg" />
        {product.badges.map((badge) => (
          <Badge key={badge}>{badge}</Badge>
        ))}
      </div>
      <p className="text-muted mt-2 text-xs">
        Inclusive of all taxes. {off > 0 && <>You save {formatINR(mrp - price)}.</>}
      </p>

      {/* Colour */}
      {colours.length > 0 && (
        <fieldset className="mt-8">
          <legend className="mb-3 text-xs tracking-[0.14em] uppercase">
            Colour: <span className="text-muted tracking-normal normal-case">{colour}</span>
          </legend>
          <div className="flex flex-wrap gap-3">
            {colours.map((option) => (
              <button
                key={option.name}
                type="button"
                onClick={() => setColour(option.name)}
                aria-pressed={colour === option.name}
                aria-label={option.name}
                title={option.name}
                className={cn(
                  'ring-offset-ivory size-9 rounded-full ring-offset-2 transition-all duration-300',
                  colour === option.name ? 'ring-ink ring-1' : 'hover:ring-line-strong ring-1 ring-transparent',
                )}
              >
                <span
                  className="block size-full rounded-full ring-1 ring-black/10 ring-inset"
                  style={{ backgroundColor: option.hex }}
                />
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {/* Size */}
      {sizes.length > 1 && (
        <fieldset id="size-picker" className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <legend className="text-xs tracking-[0.14em] uppercase">
              {product.sizeLabel}:{' '}
              <span className="text-muted tracking-normal normal-case">{size ?? 'Select'}</span>
            </legend>
            {(APPAREL.includes(product.category) || product.category === 'footwear') && (
              <button
                type="button"
                onClick={() => setSizeGuide(true)}
                className="text-muted hover:text-ink flex items-center gap-1.5 text-xs underline underline-offset-4"
              >
                <Ruler className="size-3.5" /> Size guide
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {sizes.map((option) => {
              const unavailable = unavailableSizes.includes(option);
              return (
                <button
                  key={option}
                  type="button"
                  disabled={unavailable}
                  onClick={() => {
                    setSize(option);
                    setSizeError(false);
                  }}
                  aria-pressed={size === option}
                  className={cn(
                    'h-11 min-w-14 px-4 text-sm transition-all duration-200',
                    size === option ? 'bg-ink text-ivory' : 'bg-paper ring-line hover:ring-ink ring-1',
                    unavailable &&
                      'text-subtle ring-line hover:ring-line cursor-not-allowed bg-transparent line-through',
                  )}
                >
                  {option}
                </button>
              );
            })}
          </div>
          {sizeError && (
            <p className="animate-fade-in text-danger mt-3 text-xs" role="alert">
              Please choose a {product.sizeLabel.toLowerCase()} to continue.
            </p>
          )}
        </fieldset>
      )}

      {/* Stock */}
      <div className="mt-8 flex items-center gap-2 text-sm" aria-live="polite">
        {soldOut ? (
          <>
            <span className="bg-danger size-2 rounded-full" />{' '}
            <span className="text-danger">{selected || sizes.length <= 1 ? 'Sold out' : 'Sold out in this colour'}</span>
          </>
        ) : stock <= 5 ? (
          <>
            <span className="bg-clay size-2 animate-pulse rounded-full" />
            <span className="text-clay">Only {stock} left in stock. Order soon.</span>
          </>
        ) : (
          <>
            <span className="bg-success size-2 rounded-full" />{' '}
            <span className="text-success">In stock</span>
          </>
        )}
      </div>

      {/* Actions */}
      <div className="mt-5 flex gap-3">
        {!soldOut && <QuantityStepper value={quantity} onChange={setQuantity} max={maxQuantity} />}
        <Button
          size="lg"
          className="flex-1"
          disabled={soldOut}
          loading={busy}
          onClick={() => void handleAdd()}
          icon={added ? <Check className="size-4" /> : undefined}
        >
          {soldOut ? 'Out of stock' : added ? 'Added to cart' : 'Add to cart'}
        </Button>
        <WishlistButton product={product} variant="outline" />
      </div>
      {!soldOut && (
        <Button size="lg" variant="clay" className="mt-3 w-full" disabled={busy} onClick={() => void handleBuyNow()}>
          Buy now
        </Button>
      )}

      {/* Sticky buy bar on phones and tablets. */}
      {!soldOut && (
        <div className="border-line bg-ivory/95 fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t px-4 py-3 shadow-[0_-8px_24px_-12px_rgb(30_77_59/0.25)] backdrop-blur lg:hidden">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs">{product.name}</p>
            <Price price={price} mrp={mrp} size="sm" />
          </div>
          <Button size="md" variant="secondary" disabled={busy} onClick={() => void handleAdd()}>
            {added ? 'Added' : 'Add to cart'}
          </Button>
          <Button size="md" disabled={busy} onClick={() => void handleBuyNow()}>
            Buy now
          </Button>
        </div>
      )}

      <PincodeChecker returnWindowDays={config.returnWindowDays} codEnabled={config.codEnabled} />

      <ul className="border-line text-ink-soft mt-6 grid grid-cols-1 gap-3 border-t pt-6 text-xs sm:grid-cols-3">
        <li className="flex items-center gap-2">
          <Truck className="text-muted size-4 shrink-0" />
          {config.freeShippingThreshold > 0
            ? `Free shipping over ${formatINR(config.freeShippingThreshold)}`
            : 'Free shipping'}
        </li>
        {config.returnWindowDays > 0 && (
          <li className="flex items-center gap-2">
            <RotateCcw className="text-muted size-4 shrink-0" /> {config.returnWindowDays}-day returns
          </li>
        )}
        <li className="flex items-center gap-2">
          <ShieldCheck className="text-muted size-4 shrink-0" /> Secure checkout
        </li>
      </ul>

      {brand && (
        <Link
          href={`/brands/${brand.slug}`}
          className="group bg-paper ring-line hover:ring-ink mt-6 flex items-center gap-4 p-4 ring-1 transition-shadow"
        >
          <div className="bg-sand relative size-14 shrink-0 overflow-hidden">
            {brand.image && <Image src={brand.image} alt="" fill sizes="56px" className="object-cover" />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium">{brand.name}</p>
            <p className="text-muted truncate text-xs">
              {[brand.origin, brand.founded ? `Since ${brand.founded}` : null].filter(Boolean).join(' · ')}
            </p>
          </div>
          <span className="ml-auto text-xs tracking-[0.14em] uppercase underline-offset-4 group-hover:underline">
            Shop brand
          </span>
        </Link>
      )}

      <Modal open={sizeGuide} onClose={() => setSizeGuide(false)} title="Size guide" className="sm:max-w-xl">
        <SizeGuide footwear={product.category === 'footwear'} />
      </Modal>
    </div>
  );
}

interface Serviceability {
  pincode: string;
  serviceable: boolean;
  codAvailable: boolean;
  expressAvailable: boolean;
  estimatedDays: number;
  expressDays: number;
  message: string | null;
}

export function PincodeChecker({ returnWindowDays, codEnabled }: { returnWindowDays: number; codEnabled: boolean }) {
  const [pincode, setPincode] = useState('');
  const [result, setResult] = useState<Serviceability | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function check(event: React.FormEvent) {
    event.preventDefault();
    if (!/^[1-9]\d{5}$/.test(pincode)) {
      setError('Enter a valid 6-digit PIN code.');
      setResult(null);
      return;
    }
    setError('');
    setLoading(true);
    try {
      setResult(await apiGet<Serviceability>(`/checkout/serviceability?pincode=${pincode}`));
    } catch (err) {
      setError(errorMessage(err));
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={(event) => void check(event)} className="bg-paper ring-line mt-8 p-5 ring-1">
      <label htmlFor="pincode" className="flex items-center gap-2 text-xs tracking-[0.14em] uppercase">
        <MapPin className="size-4" /> Check delivery
      </label>
      <div className="mt-3 flex">
        <input
          id="pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          placeholder="Enter PIN code"
          value={pincode}
          onChange={(event) => {
            setPincode(event.target.value.replace(/\D/g, ''));
            setResult(null);
          }}
          className="bg-ivory ring-line focus:ring-ink h-11 min-w-0 flex-1 px-4 text-sm ring-1 focus:outline-none"
          aria-invalid={error ? true : undefined}
        />
        <button
          type="submit"
          disabled={loading}
          className="bg-ink text-ivory hover:bg-ink-soft h-11 px-5 text-xs tracking-[0.14em] uppercase disabled:opacity-60"
        >
          {loading ? 'Checking…' : 'Check'}
        </button>
      </div>
      {error && <p className="text-danger mt-2 text-xs">{error}</p>}
      {result && (
        <div className="animate-fade-in mt-4 space-y-2 text-sm" aria-live="polite">
          {result.serviceable ? (
            <>
              <p className="text-success flex items-center gap-2">
                <PackageCheck className="size-4" /> Estimated delivery by{' '}
                <strong>
                  {formatDate(addBusinessDays(new Date(), result.estimatedDays).toISOString(), {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                </strong>
              </p>
              <p className="text-muted text-xs">
                {codEnabled && result.codAvailable ? 'Cash on delivery available' : 'Prepaid orders only'}
                {result.expressAvailable ? ` · Express delivery in ${result.expressDays} day${result.expressDays === 1 ? '' : 's'}` : ''}
                {returnWindowDays > 0 ? ` · ${returnWindowDays}-day returns` : ''}
              </p>
            </>
          ) : (
            <p className="text-danger">{result.message ?? 'Sorry, we don’t deliver to this PIN code yet.'}</p>
          )}
        </div>
      )}
    </form>
  );
}

function SizeGuide({ footwear }: { footwear: boolean }) {
  const rows = footwear
    ? [
        ['UK', 'EU', 'US (W)', 'Foot length'],
        ['4', '37', '6', '23.0 cm'],
        ['5', '38', '7', '23.8 cm'],
        ['6', '39', '8', '24.6 cm'],
        ['7', '40', '9', '25.4 cm'],
        ['8', '41', '10', '26.2 cm'],
        ['9', '42', '11', '27.1 cm'],
        ['10', '43', '12', '27.9 cm'],
      ]
    : [
        ['Size', 'Chest (in)', 'Waist (in)', 'Hip (in)'],
        ['XS', '32', '26', '34'],
        ['S', '34', '28', '36'],
        ['M', '36', '30', '38'],
        ['L', '39', '33', '41'],
        ['XL', '42', '36', '44'],
        ['XXL', '45', '39', '47'],
      ];
  return (
    <div>
      <p className="text-muted mb-6 text-sm leading-6">
        {footwear
          ? 'Measure your foot from heel to longest toe. Between sizes? Choose the larger one.'
          : 'Body measurements. Between sizes? Size up for a relaxed fit, or down for a closer fit.'}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-ink border-b text-left text-xs tracking-[0.12em] uppercase">
            {rows[0]!.map((cell) => (
              <th key={cell} className="py-3 font-medium">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(1).map((row) => (
            <tr key={row[0]} className="border-line border-b">
              {row.map((cell, index) => (
                <td key={index} className={cn('py-3', index === 0 && 'font-medium')}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
