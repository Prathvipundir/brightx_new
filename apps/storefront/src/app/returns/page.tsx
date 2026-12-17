import { Suspense } from 'react';
import { ClipboardCheck, PackageOpen, RotateCcw, Wallet } from 'lucide-react';
import { ReturnCentre } from './return-centre';
import { Accordion } from '@/components/ui/interactive';
import { Breadcrumbs, Container, PageHeader, Skeleton } from '@/components/ui/primitives';
import { getPublicConfig, getReturnReasons } from '@/lib/api/catalog';
import { pageMetadata } from '@/lib/seo';

export function generateMetadata() {
  return pageMetadata('/returns', {
    title: 'Returns & refunds',
    description: 'How to return an item and how refunds work.',
  });
}

const steps = [
  { icon: RotateCcw, title: 'Request a return', body: 'Choose the items and the reason from your delivered order.' },
  { icon: ClipboardCheck, title: 'We review it', body: 'Our team checks the request and confirms the next steps.' },
  { icon: PackageOpen, title: 'Send it back', body: 'Hand the items over as arranged by customer care.' },
  { icon: Wallet, title: 'Refund issued', body: 'To your original payment method or as store credit.' },
];

export default async function ReturnsPage() {
  const [config, reasons] = await Promise.all([getPublicConfig(), getReturnReasons()]);
  const days = config.returnWindowDays;
  const policy = [
    {
      id: 'window',
      title: 'Return window',
      content:
        days > 0
          ? `You can request a return within ${days} days of delivery. Products should be unused and in their original, sealed packaging unless they arrived damaged or leaking.`
          : 'Please contact customer care about returns.',
    },
    {
      id: 'damaged',
      title: 'Damaged, leaking or wrong items',
      content: `If something arrives damaged, leaking or is not what you ordered, request a return from your order page or contact us at ${config.supportEmail}${config.supportPhone ? ` or ${config.supportPhone}` : ''}. A photo of the item and the packaging helps us resolve it quickly.`,
    },
    {
      id: 'refunds',
      title: 'How refunds work',
      content:
        'Once your return is approved, the refund goes back to your original payment method. Cash on delivery orders are refunded to your bank account or as store credit. Your bank may take a few working days to show the amount.',
    },
  ];

  return (
    <Container className="pb-24">
      <PageHeader
        eyebrow="Customer care"
        title="Returns & refunds"
        description={
          days > 0
            ? `Something not right? You can request a return within ${days} days of delivery.`
            : 'Something not right with your order? We are here to help.'
        }
      >
        <Breadcrumbs items={[{ label: 'Returns & refunds' }]} />
      </PageHeader>

      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(({ icon: Icon, title, body }, index) => (
          <li key={title} className="bg-paper ring-line rounded-[var(--radius-card)] p-6 ring-1 md:p-7">
            <div className="flex items-center justify-between">
              <span className="bg-mint-soft text-forest grid size-11 place-items-center rounded-full">
                <Icon className="size-5" strokeWidth={1.5} />
              </span>
              <span className="font-display text-subtle text-2xl">0{index + 1}</span>
            </div>
            <p className="mt-6 font-medium">{title}</p>
            <p className="text-muted mt-1 text-sm leading-6">{body}</p>
          </li>
        ))}
      </ol>

      <div className="mt-16 grid gap-12 lg:grid-cols-[1fr_400px]">
        <section id="start">
          <h2 className="font-display text-display-sm">Start a return</h2>
          <Suspense fallback={<Skeleton className="mt-8 h-64 rounded-[var(--radius-card)]" />}>
            <ReturnCentre reasons={reasons} returnWindowDays={days} />
          </Suspense>
        </section>
        <section>
          <h2 className="font-display mb-6 text-2xl">Our policy</h2>
          <Accordion items={policy} defaultOpen="window" />
        </section>
      </div>
    </Container>
  );
}
