'use client';

import { useCallback, useEffect, useState } from 'react';
import { Award, Check, Copy, Gift, Ticket } from 'lucide-react';
import { AccountHeading } from '@/components/account/account-shell';
import { Button } from '@/components/ui/button';
import { Card, Pill, Skeleton } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/interactive';
import type { LoyaltyProgram } from '@/lib/api/catalog';
import { errorMessage } from '@/lib/api/http';
import { rupees } from '@/lib/api/mappers';
import { api, useShop } from '@/lib/store';
import { cn, formatDate, formatINR } from '@/lib/utils';

interface Mine {
  balance: number;
  totalSpent: number;
  tier: { name: string; perks: string[]; pointsPer100: number } | null;
  nextTier: { name: string; minSpend: number; remaining: number } | null;
  history: { id: string; type: string; points: number; reason: string; createdAt: string; expiresAt: string | null }[];
  vouchers: { code: string; name: string; endsAt: string | null; usedCount: number; createdAt: string }[];
}

interface Referral {
  enabled: boolean;
  code: string | null;
  link: string;
  referrerPoints: number;
  refereePoints: number;
  referrals: { name: string; status: string; createdAt: string }[];
  pointsEarned: number;
}

type Reward = LoyaltyProgram['rewards'][number];

export function RewardsView({ program, pointValue }: { program: LoyaltyProgram; pointValue: number }) {
  const toast = useShop((state) => state.toast);
  const [mine, setMine] = useState<Mine | null>(null);
  const [referral, setReferral] = useState<Referral | null>(null);
  const [confirm, setConfirm] = useState<Reward | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [me, ref] = await Promise.all([api<Mine>('/loyalty/me'), api<Referral>('/me/referral').catch(() => null)]);
      setMine(me);
      setReferral(ref);
    } catch (error) {
      toast({ title: 'Could not load your rewards', description: errorMessage(error), tone: 'error' });
    }
  }, [toast]);

  useEffect(() => {
    Promise.all([api<Mine>('/loyalty/me'), api<Referral>('/me/referral').catch(() => null)])
      .then(([me, ref]) => {
        setMine(me);
        setReferral(ref);
      })
      .catch((error: unknown) => toast({ title: 'Could not load your rewards', description: errorMessage(error), tone: 'error' }));
  }, [toast]);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // Clipboard blocked; the text is visible to copy by hand.
    }
  }

  async function redeem(reward: Reward) {
    setBusy(true);
    try {
      const voucher = await api<{ code: string; title: string }>(`/loyalty/me/rewards/${encodeURIComponent(reward.id)}/redeem`, {
        method: 'POST',
      });
      setConfirm(null);
      toast({ title: `${voucher.title} unlocked`, description: `Use code ${voucher.code} at checkout.`, tone: 'success' });
      await load();
    } catch (error) {
      toast({ title: 'Could not redeem', description: errorMessage(error), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  if (!mine) return <Skeleton className="h-[520px] rounded-[var(--radius-card)]" />;

  const progress = mine.nextTier
    ? Math.min(100, (mine.totalSpent / Math.max(1, mine.nextTier.minSpend)) * 100)
    : 100;

  return (
    <div className="space-y-8">
      <AccountHeading title="Rewards" description="Earn points on delivered orders and spend them on vouchers." />

      <section className="bg-forest text-ivory relative overflow-hidden rounded-[var(--radius-card)] p-6 md:p-10">
        <div className="bg-mint/20 absolute -top-20 -right-20 size-64 rounded-full blur-2xl" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-ivory/70 text-sm">{mine.tier?.name ?? 'Member'}</p>
            <p className="font-display mt-2 text-6xl">{mine.balance.toLocaleString('en-IN')}</p>
            <p className="text-ivory/70 mt-1 text-sm">points · worth {formatINR(mine.balance * pointValue)}</p>
          </div>
          {mine.nextTier && (
            <div className="w-full max-w-xs">
              <p className="text-ivory/80 text-sm">
                Spend {formatINR(rupees(mine.nextTier.remaining))} more to reach {mine.nextTier.name}
              </p>
              <div className="bg-ivory/20 mt-3 h-1.5 rounded-full">
                <div className="bg-mint h-full rounded-full" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
        </div>
        {mine.tier?.perks.length ? (
          <ul className="text-ivory/85 relative mt-8 flex flex-wrap gap-2 text-xs">
            {mine.tier.perks.map((perk) => (
              <li key={perk} className="bg-ivory/10 rounded-full px-3 py-1.5">
                {perk}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {program.rewards.length > 0 && (
        <section>
          <h2 className="font-display mb-4 text-2xl">Redeem points</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {program.rewards.map((reward) => {
              const affordable = mine.balance >= reward.cost;
              return (
                <li key={reward.id} className="bg-paper ring-line flex flex-col rounded-[var(--radius-card)] p-5 ring-1">
                  <Gift className="text-forest size-5" strokeWidth={1.5} />
                  <p className="mt-4 font-medium">{reward.title}</p>
                  <p className="text-muted mt-1 flex-1 text-sm">{reward.description}</p>
                  <div className="mt-5 flex items-center justify-between gap-3">
                    <span className="text-sm">{reward.cost.toLocaleString('en-IN')} pts</span>
                    <Button size="sm" variant={affordable ? 'primary' : 'secondary'} disabled={!affordable} onClick={() => setConfirm(reward)}>
                      {affordable ? 'Redeem' : `${(reward.cost - mine.balance).toLocaleString('en-IN')} more`}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {mine.vouchers.length > 0 && (
        <Card>
          <h2 className="font-display mb-4 text-2xl">Your vouchers</h2>
          <ul className="divide-line divide-y">
            {mine.vouchers.map((voucher) => (
              <li key={voucher.code} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <Ticket className="text-forest size-4" />
                  <div>
                    <p className="text-sm font-medium">{voucher.code}</p>
                    <p className="text-muted text-xs">
                      {voucher.name}
                      {voucher.endsAt && ` · valid until ${formatDate(voucher.endsAt)}`}
                    </p>
                  </div>
                </div>
                {voucher.usedCount > 0 ? (
                  <Pill>Used</Pill>
                ) : (
                  <button type="button" onClick={() => void copy(voucher.code)} className="text-forest flex items-center gap-1 text-xs">
                    {copied === voucher.code ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {referral?.enabled && referral.code && (
        <Card>
          <h2 className="font-display text-2xl">Refer a friend</h2>
          <p className="text-muted mt-2 text-sm">
            Your friend gets {referral.refereePoints.toLocaleString('en-IN')} points when they sign up with your link, and you get{' '}
            {referral.referrerPoints.toLocaleString('en-IN')} points when their first order is delivered.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void copy(referral.link)}
              className="bg-sand hover:bg-linen flex min-w-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm"
            >
              <span className="truncate">{referral.link}</span>
              {copied === referral.link ? <Check className="size-4 shrink-0" /> : <Copy className="size-4 shrink-0" />}
            </button>
          </div>
          {referral.referrals.length > 0 && (
            <p className="text-muted mt-4 text-xs">
              {referral.referrals.length} friend{referral.referrals.length === 1 ? '' : 's'} joined ·{' '}
              {referral.pointsEarned.toLocaleString('en-IN')} points earned
            </p>
          )}
        </Card>
      )}

      <Card>
        <h2 className="font-display mb-4 text-2xl">Points history</h2>
        {mine.history.length === 0 ? (
          <p className="text-muted text-sm">No points activity yet.</p>
        ) : (
          <ul className="divide-line divide-y">
            {mine.history.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <Award className="text-muted size-4" />
                  <div>
                    <p>{entry.reason}</p>
                    <p className="text-muted text-xs">{formatDate(entry.createdAt)}</p>
                  </div>
                </div>
                <span className={cn('font-medium', entry.points >= 0 ? 'text-success' : 'text-ink')}>
                  {entry.points >= 0 ? '+' : ''}
                  {entry.points.toLocaleString('en-IN')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {program.tiers.length > 0 && (
        <section>
          <h2 className="font-display mb-4 text-2xl">Membership tiers</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {program.tiers.map((tier) => (
              <li
                key={tier.id}
                className={cn(
                  'bg-paper ring-line rounded-[var(--radius-card)] p-5 ring-1',
                  mine.tier?.name === tier.name && 'ring-forest ring-2',
                )}
              >
                <p className="font-medium">{tier.name}</p>
                <p className="text-muted mt-1 text-xs">{tier.minSpend ? `From ${formatINR(tier.minSpend)} spent` : 'On joining'}</p>
                <ul className="text-ink-soft mt-3 space-y-1 text-xs">
                  {tier.perks.map((perk) => (
                    <li key={perk}>· {perk}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal open={confirm !== null} onClose={() => !busy && setConfirm(null)} title="Redeem this reward?">
        {confirm && (
          <div className="space-y-5">
            <p className="text-sm">
              {confirm.title} for {confirm.cost.toLocaleString('en-IN')} points. You will get a single-use code to apply at checkout.
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" disabled={busy} onClick={() => setConfirm(null)}>
                Not now
              </Button>
              <Button loading={busy} onClick={() => void redeem(confirm)}>
                Redeem
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
