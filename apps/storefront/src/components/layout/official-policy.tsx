import { ExternalLink } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { Breadcrumbs, Container, PageHeader } from '@/components/ui/primitives';
import { getPublicConfig } from '@/lib/api/catalog';

/** The official BrightX policies, published on brightxstain.com. */
export const OFFICIAL_POLICIES = [
  { label: 'Terms & conditions', href: 'https://brightxstain.com/business-page/terms-and-conditions' },
  { label: 'Privacy policy', href: 'https://brightxstain.com/business-page/privacy-policy' },
  { label: 'Return policy', href: 'https://brightxstain.com/business-page/return-policy' },
  { label: 'Refund policy', href: 'https://brightxstain.com/business-page/refund-policy' },
  { label: 'Cancellation policy', href: 'https://brightxstain.com/business-page/cancellation-policy' },
] as const;

export async function OfficialPolicy({ title, href }: { title: string; href: string }) {
  const config = await getPublicConfig();
  return (
    <Container className="pb-24">
      <PageHeader eyebrow="Policies" title={title}>
        <Breadcrumbs items={[{ label: title }]} />
      </PageHeader>
      <div className="bg-paper ring-line max-w-3xl rounded-[var(--radius-card)] p-8 ring-1 md:p-10">
        <p className="text-ink-soft text-[15px] leading-7">
          The current {title.toLowerCase()} for {config.legalName || config.storeName} is published on our
          official website.
        </p>
        <ButtonLink href={href} className="mt-6">
          Read the {title.toLowerCase()} <ExternalLink className="size-4" />
        </ButtonLink>
        <h2 className="mt-10 font-medium">Other policies</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {OFFICIAL_POLICIES.filter((policy) => policy.href !== href).map((policy) => (
            <li key={policy.href}>
              <a href={policy.href} className="text-forest underline underline-offset-4">
                {policy.label}
              </a>
            </li>
          ))}
        </ul>
        <p className="text-muted mt-10 text-sm">
          Questions? Email{' '}
          <a href={`mailto:${config.supportEmail}`} className="text-forest underline underline-offset-4">
            {config.supportEmail}
          </a>
          {config.supportPhone ? ` or call ${config.supportPhone}` : ''}.
        </p>
      </div>
    </Container>
  );
}
