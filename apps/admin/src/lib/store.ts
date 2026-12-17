'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { ADAPTERS, DEPENDENCIES, loadInbox, loadSettings, saveSettingsGroup } from './api/adapters';
import { api, errorMessage, getSession, onSessionChange, type StaffSession } from './api/client';
import { emptyDb, type CollectionKey, type Database } from './db';
import type { AdminUser, FieldChange } from './types';
import { generateId } from './utils';

export type { CollectionKey, Database } from './db';
export type RecordOf<K extends CollectionKey> = Database[K][number];
export type AnyRecord = { id: string; createdAt?: string; updatedAt?: string } & Record<
  string,
  unknown
>;

export interface Toast {
  id: string;
  title: string;
  description?: string;
  tone?: 'success' | 'error' | 'info';
  /** How long it stays up, in ms (default 4.5 s). */
  duration?: number;
}

export type ThemePreference = 'light' | 'dark' | 'system';

interface AuditInput {
  action: string;
  resource: string;
  recordId: string;
  recordLabel: string;
  changes?: FieldChange[];
}

type LoadState = 'loading' | 'ready' | 'error';

interface AdminState {
  db: Database;
  /** Per collection: whether it has been loaded from the API. */
  status: Partial<Record<CollectionKey | 'settings' | 'notifications', LoadState>>;
  errors: Partial<Record<CollectionKey | 'settings' | 'notifications', string>>;
  session: StaffSession | null;
  hydrated: boolean;
  sidebarCollapsed: boolean;
  theme: ThemePreference;
  commandOpen: boolean;
  toasts: Toast[];

  /** Loads collections (and what they reference) that haven't been loaded yet. */
  ensure: (keys: CollectionKey[]) => Promise<void>;
  /** Reloads collections from the API. */
  refresh: (keys: CollectionKey[]) => Promise<void>;
  /** Loads the full version of one record (e.g. an order with its timeline). */
  loadRecord: (key: CollectionKey, id: string) => Promise<void>;
  create: <K extends CollectionKey>(
    key: K,
    record: Partial<RecordOf<K>>,
    label?: string,
  ) => Promise<string>;
  update: <K extends CollectionKey>(
    key: K,
    id: string,
    patch: Partial<RecordOf<K>>,
    options?: { action?: string; label?: string; silent?: boolean },
  ) => Promise<void>;
  updateMany: <K extends CollectionKey>(
    key: K,
    ids: string[],
    patch: Partial<RecordOf<K>>,
    action?: string,
  ) => Promise<void>;
  remove: <K extends CollectionKey>(key: K, ids: string[]) => Promise<void>;
  ensureSettings: () => Promise<void>;
  saveSettings: (group: string, values: Record<string, unknown>) => Promise<void>;
  /** The API writes the audit trail itself; kept so workflow code can stay declarative. */
  audit: (entry: AuditInput) => void;
  loadNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  setSession: (session: StaffSession | null) => void;
  setTheme: (theme: ThemePreference) => void;
  toggleSidebar: () => void;
  setCommandOpen: (open: boolean) => void;
  toast: (toast: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const inflight = new Map<string, Promise<void>>();

function withDeps(keys: CollectionKey[]): CollectionKey[] {
  const all = new Set<CollectionKey>();
  for (const key of keys) {
    all.add(key);
    for (const dep of DEPENDENCIES[key] ?? []) all.add(dep);
  }
  return [...all];
}

export const useAdmin = create<AdminState>()(
  persist(
    (set, get) => {
      const list = (key: CollectionKey) => get().db[key] as unknown as AnyRecord[];
      const setList = (key: CollectionKey, records: AnyRecord[]) =>
        set((state) => ({ db: { ...state.db, [key]: records } as Database }));

      const loadOne = (key: CollectionKey): Promise<void> => {
        const running = inflight.get(key);
        if (running) return running;
        set((state) => ({ status: { ...state.status, [key]: state.status[key] === 'ready' ? 'ready' : 'loading' } }));
        const promise = ADAPTERS[key]
          .load()
          .then((records) => {
            set((state) => ({
              db: { ...state.db, [key]: records } as Database,
              status: { ...state.status, [key]: 'ready' },
              errors: { ...state.errors, [key]: undefined },
            }));
          })
          .catch((error: unknown) => {
            set((state) => ({
              status: { ...state.status, [key]: state.status[key] === 'ready' ? 'ready' : 'error' },
              errors: { ...state.errors, [key]: errorMessage(error) },
            }));
          })
          .finally(() => inflight.delete(key));
        inflight.set(key, promise);
        return promise;
      };

      /** After a change, reload the collection and mark the audit log as stale. */
      const afterChange = async (key: CollectionKey) => {
        set((state) => ({ status: { ...state.status, 'audit-logs': undefined } }));
        await loadOne(key);
      };

      return {
        db: emptyDb(),
        status: {},
        errors: {},
        session: null,
        hydrated: false,
        sidebarCollapsed: false,
        theme: 'system',
        commandOpen: false,
        toasts: [],

        ensure: async (keys) => {
          const { status } = get();
          await Promise.all(
            withDeps(keys)
              .filter((key) => status[key] !== 'ready')
              .map(loadOne),
          );
        },

        refresh: async (keys) => {
          await Promise.all(keys.map(loadOne));
        },

        loadRecord: async (key, id) => {
          const adapter = ADAPTERS[key];
          if (!adapter.loadOne) return;
          const full = (await adapter.loadOne(id)) as AnyRecord;
          const current = list(key);
          setList(
            key,
            current.some((r) => r.id === id) ? current.map((r) => (r.id === id ? full : r)) : [full, ...current],
          );
        },

        create: async (key, record) => {
          const adapter = ADAPTERS[key];
          if (!adapter.create) throw new Error('Records of this kind can’t be created here.');
          const created = (await adapter.create(record as Record<string, unknown>)) as AnyRecord;
          setList(key, [created, ...list(key).filter((r) => r.id !== created.id)]);
          void afterChange(key);
          return created.id;
        },

        update: async (key, id, patch) => {
          const adapter = ADAPTERS[key];
          if (!adapter.update) throw new Error('Records of this kind can’t be edited here.');
          const before = list(key).find((r) => r.id === id);
          if (!before) throw new Error('This record is no longer available. Refresh and try again.');
          const after = { ...before, ...patch } as AnyRecord;
          setList(key, list(key).map((r) => (r.id === id ? after : r)));
          try {
            await adapter.update(id, patch as Record<string, unknown>, before);
          } catch (error) {
            setList(key, list(key).map((r) => (r.id === id ? before : r)));
            throw error;
          }
          await afterChange(key);
        },

        updateMany: async (key, ids, patch) => {
          const adapter = ADAPTERS[key];
          if (!adapter.update) throw new Error('Records of this kind can’t be edited here.');
          const targets = new Set(ids);
          const snapshot = list(key);
          setList(key, snapshot.map((r) => (targets.has(r.id) ? { ...r, ...patch } : r)));
          const results = await Promise.allSettled(
            snapshot
              .filter((r) => targets.has(r.id))
              .map((r) => adapter.update!(r.id, patch as Record<string, unknown>, r)),
          );
          await afterChange(key);
          const failed = results.filter((r) => r.status === 'rejected');
          if (failed.length)
            throw new Error(
              `${failed.length} of ${ids.length} couldn’t be updated: ${errorMessage((failed[0] as PromiseRejectedResult).reason)}`,
            );
        },

        remove: async (key, ids) => {
          const adapter = ADAPTERS[key];
          if (!adapter.remove) throw new Error('Records of this kind can’t be deleted.');
          const snapshot = list(key);
          const targets = new Set(ids);
          setList(key, snapshot.filter((r) => !targets.has(r.id)));
          const results = await Promise.allSettled(
            snapshot.filter((r) => targets.has(r.id)).map((r) => adapter.remove!(r.id, r)),
          );
          const failed = results.filter((r) => r.status === 'rejected');
          await afterChange(key);
          if (failed.length)
            throw new Error(errorMessage((failed[0] as PromiseRejectedResult).reason));
        },

        ensureSettings: async () => {
          if (get().status.settings === 'ready') return;
          try {
            const settings = await loadSettings();
            set((state) => ({
              db: { ...state.db, settings },
              status: { ...state.status, settings: 'ready' },
            }));
          } catch (error) {
            set((state) => ({
              status: { ...state.status, settings: 'error' },
              errors: { ...state.errors, settings: errorMessage(error) },
            }));
          }
        },

        saveSettings: async (group, values) => {
          await saveSettingsGroup(group, values);
          set((state) => ({ status: { ...state.status, settings: undefined, 'audit-logs': undefined } }));
          await get().ensureSettings();
        },

        audit: () => {},

        loadNotifications: async () => {
          try {
            const notifications = await loadInbox();
            set((state) => ({
              db: { ...state.db, notifications },
              status: { ...state.status, notifications: 'ready' },
            }));
          } catch {
            /* The bell just stays empty. */
          }
        },
        markNotificationRead: (id) => {
          set((state) => ({
            db: {
              ...state.db,
              notifications: state.db.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
            },
          }));
          void api(`/notifications/inbox/${id}/read`, { method: 'POST' }).catch(() => {});
        },
        markAllNotificationsRead: () => {
          set((state) => ({
            db: {
              ...state.db,
              notifications: state.db.notifications.map((n) => ({ ...n, read: true })),
            },
          }));
          void api('/notifications/inbox/read-all', { method: 'POST' }).catch(() => {});
        },

        setSession: (session) =>
          set(session ? { session } : { session: null, db: emptyDb(), status: {}, errors: {} }),
        setTheme: (theme) => set({ theme }),
        toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
        setCommandOpen: (commandOpen) => set({ commandOpen }),
        toast: (toast) => {
          const id = generateId('T');
          set((state) => ({ toasts: [...state.toasts.slice(-3), { ...toast, id }] }));
          setTimeout(() => get().dismissToast(id), toast.duration ?? 4500);
        },
        dismissToast: (id) =>
          set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
      };
    },
    {
      name: 'brightx-admin',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      // Only interface preferences are remembered; data always comes from the API.
      partialize: (state) => ({ sidebarCollapsed: state.sidebarCollapsed, theme: state.theme }),
      migrate: (persisted) => persisted as AdminState,
    },
  ),
);

if (typeof window !== 'undefined') {
  useAdmin.setState({ session: getSession() });
  onSessionChange((session) => useAdmin.getState().setSession(session));
}

/** The signed-in staff member, shaped like a team-member record. */
export function useCurrentUser(): AdminUser {
  const session = useAdmin((state) => state.session);
  const user = session?.user;
  return {
    id: user?.id ?? '',
    name: user?.name ?? '',
    email: user?.email ?? '',
    phone: '',
    roleId: user?.roleId ?? '',
    department: user?.roleName ?? '',
    status: 'active',
    twoFactor: false,
    lastActiveAt: '',
    createdAt: '',
    updatedAt: '',
  };
}

export function useCollection<K extends CollectionKey>(key: K): Database[K] {
  useEnsure([key]);
  return useAdmin((state) => state.db[key]);
}

/** Loads the given collections (once) when a component mounts. */
export function useEnsure(keys: CollectionKey[]) {
  const ensure = useAdmin((state) => state.ensure);
  const signedIn = useAdmin((state) => Boolean(state.session));
  const id = keys.join('|');
  useEffect(() => {
    if (signedIn) void ensure(id.split('|') as CollectionKey[]);
  }, [ensure, id, signedIn]);
}

/** True once every given collection has loaded (or failed). */
export function useLoaded(keys: CollectionKey[]): boolean {
  return useAdmin((state) => keys.every((key) => state.status[key] === 'ready' || state.status[key] === 'error'));
}
