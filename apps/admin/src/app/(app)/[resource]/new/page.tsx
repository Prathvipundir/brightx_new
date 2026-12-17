import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { FormSkeleton } from '@/components/resource/skeletons';
import { isResourceKey, RESOURCE_KEYS, RESOURCE_META } from '@/lib/resources/keys';
import { FormRoute } from '../routes';

export function generateStaticParams() {
  return RESOURCE_KEYS.map((resource) => ({ resource }));
}

export async function generateMetadata({
  params,
}: PageProps<'/[resource]/new'>): Promise<Metadata> {
  const { resource } = await params;
  return {
    title: isResourceKey(resource) ? `New ${RESOURCE_META[resource].singular}` : 'Not found',
  };
}

export default async function NewResourcePage({ params }: PageProps<'/[resource]/new'>) {
  // Unknown modules get a real 404 status rather than a streamed not-found.
  if (!isResourceKey((await params).resource)) notFound();
  return (
    <Suspense fallback={<FormSkeleton />}>
      <FormRoute params={params} />
    </Suspense>
  );
}
