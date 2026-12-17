import { RewardsView } from './rewards-view';
import { getLoyaltyProgram, getPublicConfig } from '@/lib/api/catalog';

export const metadata = { title: 'Rewards' };

// The balance and history belong to the signed-in customer and load in the browser.
export const instant = false;

export default async function Page() {
  const [program, config] = await Promise.all([getLoyaltyProgram(), getPublicConfig()]);
  return <RewardsView program={program} pointValue={config.pointValue} />;
}
