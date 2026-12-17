import { OFFICIAL_POLICIES, OfficialPolicy } from '@/components/layout/official-policy';

export const metadata = {
  title: 'Privacy policy',
  description: 'How BrightX collects, uses and protects your personal information.',
};

export default function PrivacyPage() {
  return <OfficialPolicy title="Privacy policy" href={OFFICIAL_POLICIES[1].href} />;
}
