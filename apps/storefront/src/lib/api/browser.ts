'use client';

import { useEffect, useState } from 'react';
import type { Product } from '@/lib/types';
import { apiGet, qs } from './http';
import { type ApiPaged, type ApiProductSummary, toProduct } from './mappers';

/** Public product list fetched in the browser (for drawers and overlays). */
export function useProductList(params: Record<string, string | number | boolean | undefined>, enabled = true) {
  const key = JSON.stringify(params);
  const [state, setState] = useState<{ key: string; products: Product[] } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    apiGet<ApiPaged<ApiProductSummary>>(`/catalog/products${qs(JSON.parse(key) as Record<string, string>)}`, { signal: controller.signal })
      .then((page) => setState({ key, products: page.data.map(toProduct) }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [key, enabled]);
  return state?.key === key ? state.products : null;
}

