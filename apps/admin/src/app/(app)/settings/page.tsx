import type { Metadata } from 'next';
import { SettingsPage } from '@/components/dashboard/settings';

export const metadata: Metadata = { title: 'System configuration' };

export default function Settings() {
  return <SettingsPage />;
}
