import { OFFICIAL_POLICIES, OfficialPolicy } from '@/components/layout/official-policy';

export const metadata = {
  title: 'Terms & conditions',
  description: 'The terms that apply when you shop with BrightX.',
};

export default function TermsPage() {
  return <OfficialPolicy title="Terms & conditions" href={OFFICIAL_POLICIES[0].href} />;
}
