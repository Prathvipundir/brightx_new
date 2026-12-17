import { Mail, MapPin, Phone } from 'lucide-react';
import { ContactForm } from './contact-form';
import { TextLink } from '@/components/ui/button';
import { Breadcrumbs, Container, PageHeader } from '@/components/ui/primitives';
import { getPublicConfig } from '@/lib/api/catalog';
import { pageMetadata } from '@/lib/seo';

export function generateMetadata() {
  return pageMetadata('/contact', {
    title: 'Contact us',
    description: 'Contact BrightX customer care by phone or email, or send us a message.',
  });
}

export default async function ContactPage() {
  const config = await getPublicConfig();
  const channels = [
    config.supportPhone && {
      icon: Phone,
      title: 'Call us',
      line: config.supportPhone,
      href: `tel:${config.supportPhone.replace(/\s/g, '')}`,
    },
    { icon: Mail, title: 'Email', line: config.supportEmail, href: `mailto:${config.supportEmail}` },
    config.address && { icon: MapPin, title: 'Address', line: config.address, href: null },
  ].filter((channel): channel is { icon: typeof Phone; title: string; line: string; href: string | null } => Boolean(channel));

  return (
    <Container className="pb-24">
      <PageHeader
        eyebrow="Customer care"
        title="We’re here to help"
        description="Questions about an order, a product or a return? Get in touch and our team will help."
      >
        <Breadcrumbs items={[{ label: 'Contact us' }]} />
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-3">
        {channels.map(({ icon: Icon, title, line, href }) => {
          const body = (
            <>
              <span className="bg-mint-soft text-forest grid size-11 place-items-center rounded-full">
                <Icon className="size-5" strokeWidth={1.5} />
              </span>
              <p className="mt-5 font-medium">{title}</p>
              <p className="text-muted mt-1 text-sm leading-6">{line}</p>
            </>
          );
          const className = 'bg-paper ring-line block rounded-[var(--radius-card)] p-7 ring-1 transition-shadow';
          return href ? (
            <a key={title} href={href} className={`${className} hover:shadow-soft hover:ring-forest`}>
              {body}
            </a>
          ) : (
            <div key={title} className={className}>
              {body}
            </div>
          );
        })}
      </div>

      <section className="mx-auto mt-16 max-w-3xl">
        <h2 className="font-display text-display-sm">Send us a message</h2>
        <p className="text-muted mt-2 mb-8 text-sm">
          For quick answers, see our <TextLink href="/faq">FAQ</TextLink> or{' '}
          <TextLink href="/track-order">track your order</TextLink>.
        </p>
        <ContactForm />
      </section>
    </Container>
  );
}
