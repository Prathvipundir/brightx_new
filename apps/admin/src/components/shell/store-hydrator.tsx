'use client';

import { useEffect } from 'react';
import { useAdmin, type ThemePreference } from '@/lib/store';

export const THEME_KEY = 'brightx-admin-theme';

/** Runs before paint (inline in <head>) so the right theme shows on first load. */
export const themeScript = `(function(){try{var t=localStorage.getItem('${THEME_KEY}')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';}catch(e){}})();`;

function apply(theme: ThemePreference) {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

/** Restores interface preferences after mount, then keeps the theme in sync. */
export function StoreHydrator() {
  const theme = useAdmin((state) => state.theme);
  const hydrated = useAdmin((state) => state.hydrated);

  useEffect(() => {
    void Promise.resolve(useAdmin.persist.rehydrate()).then(() =>
      useAdmin.setState({ hydrated: true }),
    );
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(THEME_KEY, theme);
    apply(theme);
    if (theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => apply('system');
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [theme, hydrated]);

  return null;
}
