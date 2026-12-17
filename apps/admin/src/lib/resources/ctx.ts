'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { api } from '../api/client';
import type { CollectionKey, Database } from '../db';
import { useAdmin, type RecordOf } from '../store';
import type { ActionCtx, Ctx } from './types';

const indexes = new WeakMap<object, Map<string, unknown>>();

export function makeCtx(db: Database): Ctx {
  return {
    db,
    get: <K extends CollectionKey>(key: K, id: string) => {
      const list = db[key] as { id: string }[];
      let map = indexes.get(list);
      if (!map) {
        map = new Map(list.map((record) => [record.id, record]));
        indexes.set(list, map);
      }
      return map.get(id) as RecordOf<K> | undefined;
    },
  };
}

export function useCtx(): Ctx {
  const db = useAdmin((state) => state.db);
  return useMemo(() => makeCtx(db), [db]);
}

/**
 * Context for workflow actions. `db` and `get` read the live store on every
 * access, so an action that makes several changes in a row always sees the
 * result of the previous one.
 */
export function createActionCtx(navigate: (href: string) => void): ActionCtx {
  const state = () => useAdmin.getState();
  return {
    get db() {
      return state().db;
    },
    get: (key, id) => makeCtx(state().db).get(key, id),
    create: (key, record, label) => state().create(key, record, label),
    update: (key, id, patch, options) => state().update(key, id, patch, options),
    updateMany: (key, ids, patch, action) => state().updateMany(key, ids, patch, action),
    remove: (key, ids) => state().remove(key, ids),
    api,
    refresh: (...keys) => state().refresh(keys),
    reload: (key, id) => state().loadRecord(key, id),
    audit: (entry) => state().audit(entry),
    toast: (toast) => state().toast(toast),
    navigate,
  };
}

export function useActionCtx(): ActionCtx {
  const router = useRouter();
  return useMemo(() => createActionCtx((href) => router.push(href)), [router]);
}
