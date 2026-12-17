import { ProfileView } from './profile-view';

export const metadata = { title: 'Profile' };

// Account pages render from the signed-in customer's local state, so there is
// no server-rendered segment to validate for instant navigation.
export const instant = false;

export default function Page() {
  return <ProfileView />;
}
