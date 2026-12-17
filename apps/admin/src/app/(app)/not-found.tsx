import { Compass } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { Card, EmptyState } from '@/components/ui/display';

export default function NotFound() {
  return (
    <Card>
      <EmptyState
        icon={<Compass className="size-5" />}
        title="Page not found"
        description="The page you’re looking for doesn’t exist in the admin."
        action={<ButtonLink href="/">Go to dashboard</ButtonLink>}
        className="py-24"
      />
    </Card>
  );
}
