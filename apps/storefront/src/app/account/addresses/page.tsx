import { AddressesView } from './addresses-view';

export const metadata = { title: 'Addresses' };

// Account pages render from the signed-in customer's local state, so there is
// no server-rendered segment to validate for instant navigation.
export const instant = false;

export default function Page() {
  return <AddressesView />;
}
