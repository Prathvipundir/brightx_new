import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from './login-form';
import { AuthFrame } from '@/components/account/auth-frame';
import { Skeleton } from '@/components/ui/primitives';
import { getPublicConfig } from '@/lib/api/catalog';
import { editorial, photo } from '@/lib/images';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

export default async function LoginPage() {
  const config = await getPublicConfig();
  return (
    <AuthFrame image={photo(editorial.livingRoom, { ar: '4:5' })} quote="Welcome back. Your orders and saved products are waiting.">
      <Suspense fallback={<Skeleton className="h-[520px]" />}>
        <LoginForm supportEmail={config.supportEmail} />
      </Suspense>
    </AuthFrame>
  );
}
