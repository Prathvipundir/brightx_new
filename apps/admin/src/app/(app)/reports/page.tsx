import type { Metadata } from 'next';
import { Reports } from '@/components/dashboard/reports';

export const metadata: Metadata = { title: 'Reports & analytics' };

export default function ReportsPage() {
  return <Reports />;
}
