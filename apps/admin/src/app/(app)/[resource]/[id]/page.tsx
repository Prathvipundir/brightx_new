import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DetailSkeleton } from '@/components/resource/skeletons';
import { isResourceKey, RESOURCE_META } from '@/lib/resources/keys';
import { DetailRoute } from '../routes';
import { sampleParams } from './static-params';

export function generateStaticParams() {
  return sampleParams();
}

export async function generateMetadata({
  params,
}: PageProps<'/[resource]/[id]'>): Promise<Metadata> {
  const { resource, id } = await params;
  return {
    title: isResourceKey(resource)
      ? `${decodeURIComponent(id)} · ${RESOURCE_META[resource].plural}`
      : 'Not found',
  };
}

export default function ResourceDetailPage({ params }: PageProps<'/[resource]/[id]'>) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <DetailRoute params={params} />
    </Suspense>
  );
}
