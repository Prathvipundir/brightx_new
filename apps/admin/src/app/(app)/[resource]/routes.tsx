'use client';

import { notFound } from 'next/navigation';
import { use } from 'react';
import { ResourceDetail } from '@/components/resource/resource-detail';
import { ResourceForm } from '@/components/resource/resource-form';
import { ResourceList } from '@/components/resource/resource-list';
import { isResourceKey } from '@/lib/resources/keys';

type Params = Promise<{ resource: string; id?: string }>;

function useRouteParams(params: Params) {
  const { resource, id } = use(params);
  if (!isResourceKey(resource)) notFound();
  return { resource, id: id ? decodeURIComponent(id) : undefined };
}

export function ListRoute({ params }: { params: Params }) {
  const { resource } = useRouteParams(params);
  return <ResourceList resourceKey={resource} />;
}

export function DetailRoute({ params }: { params: Params }) {
  const { resource, id } = useRouteParams(params);
  return <ResourceDetail resourceKey={resource} id={id!} />;
}

export function FormRoute({ params }: { params: Params }) {
  const { resource, id } = useRouteParams(params);
  return <ResourceForm resourceKey={resource} id={id} />;
}
