import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FormSkeleton } from '@/components/resource/skeletons';
import { isResourceKey, RESOURCE_META } from '@/lib/resources/keys';
import { FormRoute } from '../../routes';
import { sampleParams } from '../static-params';

export function generateStaticParams() {
  return sampleParams();
}

export async function generateMetadata({
  params,
}: PageProps<'/[resource]/[id]/edit'>): Promise<Metadata> {
  const { resource, id } = await params;
  return {
    title: isResourceKey(resource)
      ? `Edit ${decodeURIComponent(id)} · ${RESOURCE_META[resource].plural}`
      : 'Not found',
  };
}

export default function EditResourcePage({ params }: PageProps<'/[resource]/[id]/edit'>) {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <FormRoute params={params} />
    </Suspense>
  );
}
