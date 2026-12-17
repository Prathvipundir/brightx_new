import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RegisterForm } from './register-form';
import { AuthFrame } from '@/components/account/auth-frame';
import { Skeleton } from '@/components/ui/primitives';
import { editorial, photo } from '@/lib/images';

export const metadata: Metadata = { title: 'Create an account', robots: { index: false } };

export default function RegisterPage() {
  return (
    <AuthFrame image={photo(editorial.kitchen, { ar: '4:5' })} quote="Create your BrightX account for quicker checkout and easy order tracking.">
      <Suspense fallback={<Skeleton className="h-[640px]" />}>
        <RegisterForm />
      </Suspense>
    </AuthFrame>
  );
}
