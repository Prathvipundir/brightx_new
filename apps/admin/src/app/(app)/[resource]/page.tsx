import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ListSkeleton } from '@/components/resource/resource-list';
import { isResourceKey, RESOURCE_KEYS, RESOURCE_META } from '@/lib/resources/keys';
import { ListRoute } from './routes';

export function generateStaticParams() {
  return RESOURCE_KEYS.map((resource) => ({ resource }));
}

export async function generateMetadata({ params }: PageProps<'/[resource]'>): Promise<Metadata> {
  const { resource } = await params;
  return { title: isResourceKey(resource) ? RESOURCE_META[resource].plural : 'Not found' };
}

export default async function ResourceListPage({ params }: PageProps<'/[resource]'>) {
  // Unknown modules get a real 404 status rather than a streamed not-found.
  if (!isResourceKey((await params).resource)) notFound();
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ListRoute params={params} />
    </Suspense>
  );
}
