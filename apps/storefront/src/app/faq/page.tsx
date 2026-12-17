import { FaqBrowser } from './faq-browser';
import { ButtonLink } from '@/components/ui/button';
import { Breadcrumbs, Container, PageHeader } from '@/components/ui/primitives';
import { getFaq, getPublicConfig } from '@/lib/api/catalog';

export const metadata = {
  title: 'Frequently asked questions',
  description: 'Answers about BrightX orders, delivery, payments and returns.',
};

export default async function FaqPage() {
  const [faq, config] = await Promise.all([getFaq(), getPublicConfig()]);
  return (
    <Container className="pb-24">
      <PageHeader
        eyebrow="Help centre"
        title="Frequently asked questions"
        description="Everything you need to know about shopping with BrightX. Can’t find an answer? Get in touch with our team."
      >
        <Breadcrumbs items={[{ label: 'FAQ' }]} />
      </PageHeader>
      <FaqBrowser faqGroups={faq} />
      <section className="bg-mint-soft/60 mt-24 flex rounded-[var(--radius-card)] flex-col items-start justify-between gap-6 p-10 md:flex-row md:items-center md:p-14">
        <div>
          <p className="font-display text-display-sm">Still have a question?</p>
          <p className="text-muted mt-2 text-sm">
            {config.supportPhone ? `Call us on ${config.supportPhone} or email ${config.supportEmail}.` : `Email us at ${config.supportEmail}.`}
          </p>
        </div>
        <ButtonLink href="/contact">Contact us</ButtonLink>
      </section>
    </Container>
  );
}
