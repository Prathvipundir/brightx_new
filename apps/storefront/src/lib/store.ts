'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { ApiError, apiRequest, errorMessage, type RequestOptions } from './api/http';
import { type ApiCart, toCart } from './api/mappers';
import type { Cart, SessionUser } from './types';
import { generateId } from './utils';

export interface Toast {
  id: string;
  title: string;
  description?: string;
  image?: string;
  action?: { label: string; href: string };
  tone?: 'default' | 'success' | 'error';
}

interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: SessionUser;
}

export interface RegisterInput {
  name: string;
  email: string;
  phone?: string;
  password: string;
  newsletterOptIn?: boolean;
  referralCode?: string;
}

interface ShopState {
  /** True once persisted state is loaded and the session has been checked. */
  hydrated: boolean;

  /* Session. The refresh token is persisted; the access token lives in memory. */
  user: SessionUser | null;
  accessToken: string | null;
  refreshToken: string | null;

  /* Bag (server-side; guests are identified by a cart token). */
  cartToken: string | null;
  cart: Cart | null;
  cartBusy: boolean;

  /** Product ids. Synced with the account when signed in. */
  wishlist: string[];
  recentSearches: string[];

  /* UI (not persisted) */
  cartOpen: boolean;
  searchOpen: boolean;
  toasts: Toast[];

  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;

  loadCart: () => Promise<void>;
  addToCart: (input: { variantId: string; quantity?: number; name?: string; image?: string }) => Promise<boolean>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeFromCart: (itemId: string) => Promise<void>;
  applyCoupon: (code: string) => Promise<{ ok: boolean; message: string }>;
  removeCoupon: () => Promise<void>;
  setGiftWrap: (value: boolean) => Promise<void>;
  /** Replaces the local bag after checkout empties it on the server. */
  resetCart: () => void;

  toggleWishlist: (productId: string) => Promise<boolean>;
  moveToWishlist: (itemId: string) => Promise<void>;
  addRecentSearch: (term: string) => void;
  clearRecentSearches: () => void;

  setCartOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  toast: (toast: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;
}

let refreshing: Promise<boolean> | null = null;

/** Set by the store: API calls with the current session. */
let authRequest: <T>(path: string, options?: RequestOptions) => Promise<{ data: T; headers: Headers }> = (path, options) =>
  apiRequest(path, options);


export const useShop = create<ShopState>()(
  persist(
    (set, get) => {
      /** Applies a session from login/register/refresh. */
      const startSession = (session: AuthSession) =>
        set({ user: session.user, accessToken: session.accessToken, refreshToken: session.refreshToken });

      const endSession = () => set({ user: null, accessToken: null, refreshToken: null, cart: null, wishlist: [] });

      /** Single-flight refresh. Returns false when the session is gone. */
      const refresh = async (): Promise<boolean> => {
        const refreshToken = get().refreshToken;
        if (!refreshToken) return false;
        refreshing ??= apiRequest<AuthSession>('/auth/refresh', { method: 'POST', body: { refreshToken } })
          .then(({ data }) => {
            startSession(data);
            return true;
          })
          .catch((error: unknown) => {
            if (error instanceof ApiError && error.status >= 400 && error.status < 500) endSession();
            return false;
          })
          .finally(() => {
            refreshing = null;
          });
        return refreshing;
      };

      const cartRequest = async (path: string, options: RequestOptions = {}) => {
        const { data } = await request<ApiCart>(path, { ...options, cartToken: get().user ? null : get().cartToken });
        if (!get().user && data.guestToken && data.guestToken !== get().cartToken) set({ cartToken: data.guestToken });
        set({ cart: toCart(data) });
        return data;
      };

      const request = async <T,>(path: string, options: RequestOptions = {}) => {
        const run = () => apiRequest<T>(path, { ...options, token: get().accessToken });
        try {
          return await run();
        } catch (error) {
          if (error instanceof ApiError && error.status === 401 && get().refreshToken && (await refresh())) return run();
          throw error;
        }
      };
      authRequest = request;

      /** After sign-in: merge the guest bag and wishlist into the account. */
      const afterSignIn = async () => {
        const guestToken = get().cartToken;
        if (guestToken) {
          try {
            await request('/cart/merge', { method: 'POST', body: { guestToken } });
          } catch {
            // the guest bag may have expired; nothing to merge
          }
          set({ cartToken: null });
        }
        const local = get().wishlist;
        for (const productId of local) {
          await request('/me/wishlist', { method: 'POST', body: { productId } }).catch(() => undefined);
        }
        await Promise.all([get().loadCart(), loadWishlist()]);
      };

      const loadWishlist = async () => {
        if (!get().user) return;
        try {
          const { data } = await request<string[]>('/me/wishlist/ids');
          set({ wishlist: data });
        } catch {
          // keep what we have
        }
      };

      return {
        hydrated: false,
        user: null,
        accessToken: null,
        refreshToken: null,
        cartToken: null,
        cart: null,
        cartBusy: false,
        wishlist: [],
        recentSearches: [],
        cartOpen: false,
        searchOpen: false,
        toasts: [],

        init: async () => {
          // Data from the earlier offline prototype; never used again.
          try {
            localStorage.removeItem('nova-store');
          } catch {
            // storage unavailable
          }
          if (get().refreshToken) await refresh();
          set({ hydrated: true });
          await Promise.all([get().loadCart(), loadWishlist()]);
        },

        login: async (email, password) => {
          const { data } = await apiRequest<AuthSession>('/auth/login', { method: 'POST', body: { email, password } });
          if (data.user.kind !== 'CUSTOMER') throw new ApiError('Use the admin dashboard to sign in with a staff account.', 403);
          startSession(data);
          await afterSignIn();
        },

        register: async (input) => {
          const { data } = await apiRequest<AuthSession>('/auth/register', { method: 'POST', body: input });
          startSession(data);
          await afterSignIn();
        },

        logout: async () => {
          const refreshToken = get().refreshToken;
          endSession();
          if (refreshToken) await apiRequest('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => undefined);
        },

        loadCart: async () => {
          if (!get().user && !get().cartToken) {
            set({ cart: null });
            return;
          }
          try {
            await cartRequest('/cart');
          } catch (error) {
            if (error instanceof ApiError && error.status === 404) set({ cartToken: null, cart: null });
          }
        },

        addToCart: async ({ variantId, quantity = 1, name, image }) => {
          set({ cartBusy: true });
          try {
            await cartRequest('/cart/items', { method: 'POST', body: { variantId, quantity } });
            set({ cartOpen: true });
            if (name) get().toast({ title: 'Added to bag', description: name, image, tone: 'success' });
            return true;
          } catch (error) {
            get().toast({ title: 'Could not add to bag', description: errorMessage(error), tone: 'error' });
            return false;
          } finally {
            set({ cartBusy: false });
          }
        },

        updateQuantity: async (itemId, quantity) => {
          try {
            await cartRequest(`/cart/items/${itemId}`, { method: 'PATCH', body: { quantity } });
          } catch (error) {
            get().toast({ title: 'Could not update your bag', description: errorMessage(error), tone: 'error' });
          }
        },

        removeFromCart: async (itemId) => {
          try {
            await cartRequest(`/cart/items/${itemId}`, { method: 'DELETE' });
          } catch (error) {
            get().toast({ title: 'Could not remove the item', description: errorMessage(error), tone: 'error' });
          }
        },

        applyCoupon: async (code) => {
          try {
            const cart = await cartRequest('/cart/coupon', { method: 'PUT', body: { code: code.trim().toUpperCase() } });
            return { ok: true, message: cart.coupon.message ?? `${cart.couponCode ?? code.toUpperCase()} applied` };
          } catch (error) {
            return { ok: false, message: errorMessage(error) };
          }
        },

        removeCoupon: async () => {
          await cartRequest('/cart/coupon', { method: 'DELETE' }).catch(() => undefined);
        },

        setGiftWrap: async (giftWrap) => {
          try {
            await cartRequest('/cart/gift-wrap', { method: 'PUT', body: { giftWrap } });
          } catch (error) {
            get().toast({ title: 'Could not update gift wrap', description: errorMessage(error), tone: 'error' });
          }
        },

        resetCart: () => set({ cart: null }),

        toggleWishlist: async (productId) => {
          const has = get().wishlist.includes(productId);
          set((state) => ({ wishlist: has ? state.wishlist.filter((id) => id !== productId) : [productId, ...state.wishlist] }));
          if (get().user) {
            try {
              if (has) await request(`/me/wishlist/${productId}`, { method: 'DELETE' });
              else await request('/me/wishlist', { method: 'POST', body: { productId } });
            } catch (error) {
              set((state) => ({ wishlist: has ? [productId, ...state.wishlist] : state.wishlist.filter((id) => id !== productId) }));
              get().toast({ title: 'Could not update your wishlist', description: errorMessage(error), tone: 'error' });
              return has;
            }
          }
          return !has;
        },

        moveToWishlist: async (itemId) => {
          const item = get().cart?.items.find((line) => line.id === itemId);
          if (!item) return;
          if (!get().wishlist.includes(item.product.id)) await get().toggleWishlist(item.product.id);
          await get().removeFromCart(itemId);
        },

        addRecentSearch: (term) => {
          const value = term.trim();
          if (!value) return;
          set((state) => ({
            recentSearches: [value, ...state.recentSearches.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, 5),
          }));
        },
        clearRecentSearches: () => set({ recentSearches: [] }),

        setCartOpen: (cartOpen) => set({ cartOpen }),
        setSearchOpen: (searchOpen) => set({ searchOpen }),
        toast: (toast) => {
          const id = generateId('T');
          set((state) => ({ toasts: [...state.toasts.slice(-2), { ...toast, id }] }));
          setTimeout(() => get().dismissToast(id), 4000);
        },
        dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),
      };
    },
    {
      name: 'nova-session',
      version: 2,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      // Only identifiers and preferences are stored; account data is always fetched.
      partialize: (state) => ({
        refreshToken: state.refreshToken,
        cartToken: state.cartToken,
        wishlist: state.user ? [] : state.wishlist,
        recentSearches: state.recentSearches,
      }),
    },
  ),
);

/** Authenticated API call for the signed-in customer (refreshes the session once on 401). */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await authRequest<T>(path, options)).data;
}

/** Same as `api`, also returning response headers. */
export function apiWithHeaders<T>(path: string, options: RequestOptions = {}) {
  return authRequest<T>(path, options);
}
