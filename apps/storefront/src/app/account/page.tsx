import { AccountDashboard } from './dashboard';

export const metadata = { title: 'Overview' };

// Account pages render from the signed-in customer's local state, so there is
// no server-rendered segment to validate for instant navigation.
export const instant = false;

export default function Page() {
  return <AccountDashboard />;
}
