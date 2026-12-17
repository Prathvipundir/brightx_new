import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Campaign, CampaignChannel, CustomerSegment, Prisma } from '@brightxstain/database';
import { paginate, skipTake } from '../common/dto/pagination.dto.js';
import { DomainEvents } from '../common/events/domain-events.js';
import { searchAny } from '../common/utils/query.js';
import { SettingsService } from '../configuration/settings.service.js';
import { JobsService } from '../commerce/jobs.service.js';
import { formatRupees } from '../commerce/orders/order-events.js';
import { IntegrationsService } from '../integrations/integrations.service.js';
import { LoyaltyService } from '../loyalty/loyalty.service.js';
import { NotificationsService, renderTemplate } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AudienceDto, CampaignDto, CampaignQueryDto, UpdateCampaignDto } from './marketing.dto.js';

const CHANNEL_INTEGRATION: Record<CampaignChannel, string> = { EMAIL: 'email', SMS: 'sms', WHATSAPP: 'whatsapp', PUSH: 'push' };
const BATCH = 100;

/** Customer filter for a campaign audience, honouring each channel's marketing consent. Pure. */
export function audienceWhere(audience: AudienceDto, channel: CampaignChannel, now: Date = new Date()): Prisma.CustomerWhereInput {
  const and: Prisma.CustomerWhereInput[] = [{ status: 'ACTIVE' }];
  if (channel === 'EMAIL') and.push({ newsletterOptIn: true });
  if (channel === 'SMS') and.push({ smsOptIn: true, phone: { not: null } });
  if (channel === 'WHATSAPP') and.push({ whatsappOptIn: true, phone: { not: null } });
  if (channel === 'PUSH') and.push({ pushSubscriptions: { some: {} } });
  if (audience.segments?.length) and.push({ segment: { in: audience.segments as CustomerSegment[] } });
  if (audience.tierIds?.length) and.push({ tierId: { in: audience.tierIds } });
  if (audience.tags?.length) and.push({ tags: { hasSome: audience.tags } });
  if (audience.minOrders !== undefined) and.push({ ordersCount: { gte: audience.minOrders } });
  if (audience.maxOrders !== undefined) and.push({ ordersCount: { lte: audience.maxOrders } });
  if (audience.inactiveDays) {
    and.push({ orders: { none: { placedAt: { gte: new Date(now.getTime() - audience.inactiveDays * 86_400_000) } } } });
  }
  if (audience.hasCartItems) and.push({ carts: { some: { items: { some: {} } } } });
  return { AND: and };
}

/** Readable, unambiguous referral code: name prefix + 4 random characters. Pure apart from randomness. */
export function referralCodeFor(name: string, random: Buffer = randomBytes(4)): string {
  const prefix = name.normalize('NFKD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 6) || 'FRIEND';
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return prefix + [...random].map((b) => alphabet[b % alphabet.length]).join('');
}

@Injectable()
export class MarketingService implements OnModuleInit {
  private readonly logger = new Logger(MarketingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly integrations: IntegrationsService,
    private readonly loyalty: LoyaltyService,
    private readonly events: DomainEvents,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register({ name: 'campaigns', everyMs: 60_000, run: () => this.processCampaigns() });
    this.jobs.register({ name: 'abandoned-carts', everyMs: 10 * 60_000, run: () => this.remindAbandonedCarts() });
    this.events.on('order.confirmed', ({ orderId }) => this.markRecovered(orderId));
    this.events.on('order.delivered', ({ orderId }) => this.rewardReferrer(orderId));
  }

  /* ------------------------------ Campaigns ----------------------------- */

  async list(query: CampaignQueryDto) {
    const where: Prisma.CampaignWhereInput = { status: query.status as never, ...searchAny(query.q, ['name', 'subject']) };
    const [rows, total] = await Promise.all([
      this.prisma.campaign.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...skipTake(query) }),
      this.prisma.campaign.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async get(id: string) {
    const campaign = await this.prisma.campaign.findUnique({ where: { id } });
    if (!campaign) throw new NotFoundException('Campaign not found');
    const failures = await this.prisma.campaignRecipient.findMany({ where: { campaignId: id, status: 'FAILED' }, take: 20, select: { destination: true, error: true } });
    return { ...campaign, recentFailures: failures };
  }

  async create(dto: CampaignDto, actorName: string) {
    this.validate(dto.channel, dto);
    return this.prisma.campaign.create({
      data: { ...dto, audience: (dto.audience ?? {}) as Prisma.InputJsonValue, subject: dto.subject ?? '', createdBy: actorName },
    });
  }

  async update(id: string, dto: UpdateCampaignDto) {
    const campaign = await this.get(id);
    if (!['DRAFT', 'SCHEDULED'].includes(campaign.status)) throw new ConflictException('Only draft or scheduled campaigns can be edited');
    this.validate(dto.channel ?? campaign.channel, { ...campaign, ...dto } as CampaignDto);
    return this.prisma.campaign.update({
      where: { id },
      data: { ...dto, audience: dto.audience ? (dto.audience as Prisma.InputJsonValue) : undefined },
    });
  }

  async remove(id: string) {
    const campaign = await this.get(id);
    if (campaign.status === 'SENDING') throw new ConflictException('Cancel the campaign before deleting it');
    await this.prisma.campaign.delete({ where: { id } });
  }

  async preview(id: string) {
    const campaign = await this.get(id);
    const where = audienceWhere(campaign.audience as AudienceDto, campaign.channel);
    const [count, sample] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({ where, take: 5, select: { id: true, name: true, email: true } }),
    ]);
    const store = await this.settings.get('store');
    return {
      recipients: count,
      sample,
      providerReady: await this.integrations.isActive(CHANNEL_INTEGRATION[campaign.channel]),
      rendered: renderTemplate(campaign.body, { name: sample[0]?.name ?? 'Ananya', couponCode: campaign.couponCode ?? '', storeName: store.storeName, url: campaign.url ?? '' }),
    };
  }

  /** Schedules (or starts now). Requires the channel's integration to be connected. */
  async schedule(id: string, scheduledAt: Date | undefined) {
    const campaign = await this.get(id);
    if (!['DRAFT', 'SCHEDULED'].includes(campaign.status)) throw new ConflictException(`A ${campaign.status.toLowerCase()} campaign cannot be scheduled`);
    if (!(await this.integrations.isActive(CHANNEL_INTEGRATION[campaign.channel]))) {
      throw new UnprocessableEntityException(`Connect the ${campaign.channel.toLowerCase()} integration before sending campaigns`);
    }
    if (campaign.couponCode) {
      const coupon = await this.prisma.coupon.findUnique({ where: { code: campaign.couponCode } });
      if (!coupon || coupon.status !== 'ACTIVE') throw new UnprocessableEntityException(`Coupon ${campaign.couponCode} does not exist or is disabled`);
    }
    if (scheduledAt && scheduledAt.getTime() < Date.now() - 60_000) throw new BadRequestException('Choose a time in the future');
    await this.prisma.campaign.update({ where: { id }, data: { status: 'SCHEDULED', scheduledAt: scheduledAt ?? new Date() } });
    return this.get(id);
  }

  async cancel(id: string) {
    const campaign = await this.get(id);
    if (!['SCHEDULED', 'SENDING'].includes(campaign.status)) throw new ConflictException('Only scheduled or sending campaigns can be cancelled');
    await this.prisma.campaign.update({ where: { id }, data: { status: 'CANCELLED', completedAt: new Date() } });
    await this.prisma.campaignRecipient.updateMany({ where: { campaignId: id, status: 'QUEUED' }, data: { status: 'SKIPPED', error: 'Campaign cancelled' } });
    return this.get(id);
  }

  /** Sends one rendered message to a test destination through the real provider. */
  async sendTest(id: string, to: string) {
    const campaign = await this.get(id);
    const store = await this.settings.get('store');
    const data = { name: 'Test recipient', couponCode: campaign.couponCode ?? '', storeName: store.storeName, url: campaign.url ?? '' };
    if (campaign.channel === 'PUSH') throw new BadRequestException('Send a push test by subscribing a browser and targeting yourself');
    const row = await this.prisma.notification.create({
      data: { audience: 'CUSTOMER', channel: campaign.channel, event: `campaign-test:${id}`, destination: to, subject: renderTemplate(campaign.subject, data), body: renderTemplate(campaign.body, data) },
    });
    const ok = await this.notifications.deliver(row.id, {
      channel: campaign.channel,
      to,
      subject: row.subject,
      body: row.body,
      event: `campaign:${id}`,
      data: { ...data, ...this.templateData(campaign) },
      url: campaign.url,
    });
    const result = await this.prisma.notification.findUniqueOrThrow({ where: { id: row.id } });
    return { ok, status: result.status, error: result.error };
  }

  /** Job: starts due campaigns and sends the next batch of each running one. */
  async processCampaigns(): Promise<number> {
    const due = await this.prisma.campaign.findMany({ where: { status: 'SCHEDULED', scheduledAt: { lte: new Date() } } });
    for (const campaign of due) {
      const { count } = await this.prisma.campaign.updateMany({ where: { id: campaign.id, status: 'SCHEDULED' }, data: { status: 'SENDING', startedAt: new Date() } });
      if (!count) continue;
      await this.materialise(campaign);
    }
    let processed = 0;
    for (const campaign of await this.prisma.campaign.findMany({ where: { status: 'SENDING' } })) processed += await this.sendBatch(campaign);
    return processed;
  }

  /** Freezes the audience into recipient rows (so re-runs never double-send). */
  private async materialise(campaign: Campaign) {
    const where = audienceWhere(campaign.audience as AudienceDto, campaign.channel);
    let cursor: string | undefined;
    let targeted = 0;
    for (;;) {
      const customers = await this.prisma.customer.findMany({
        where,
        select: { id: true, email: true, phone: true },
        orderBy: { id: 'asc' },
        take: 1000,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (!customers.length) break;
      cursor = customers.at(-1)!.id;
      const rows = customers.map((c) => ({
        campaignId: campaign.id,
        customerId: c.id,
        destination: campaign.channel === 'EMAIL' ? c.email : campaign.channel === 'PUSH' ? 'push' : (c.phone ?? ''),
      }));
      targeted += (await this.prisma.campaignRecipient.createMany({ data: rows, skipDuplicates: true })).count;
    }
    await this.prisma.campaign.update({ where: { id: campaign.id }, data: { targeted } });
  }

  private async sendBatch(campaign: Campaign): Promise<number> {
    const recipients = await this.prisma.campaignRecipient.findMany({ where: { campaignId: campaign.id, status: 'QUEUED' }, take: BATCH });
    if (!recipients.length) {
      const stats = await this.prisma.campaignRecipient.groupBy({ by: ['status'], where: { campaignId: campaign.id }, _count: true });
      const count = (s: string) => stats.find((x) => x.status === s)?._count ?? 0;
      const sent = count('SENT');
      await this.prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: sent === 0 && count('FAILED') > 0 ? 'FAILED' : 'SENT', completedAt: new Date(), sent, failed: count('FAILED'), skipped: count('SKIPPED') },
      });
      return 0;
    }
    const store = await this.settings.get('store');
    const customers = await this.prisma.customer.findMany({ where: { id: { in: recipients.map((r) => r.customerId) } }, select: { id: true, name: true } });
    for (const recipient of recipients) {
      // Stop promptly if cancelled mid-batch.
      if ((await this.prisma.campaign.findUnique({ where: { id: campaign.id }, select: { status: true } }))?.status !== 'SENDING') break;
      const name = customers.find((c) => c.id === recipient.customerId)?.name.split(' ')[0] ?? '';
      const data = { name, couponCode: campaign.couponCode ?? '', storeName: store.storeName, url: campaign.url ?? '' };
      const subject = renderTemplate(campaign.subject, data);
      const body = renderTemplate(campaign.body, data);
      let ok = false;
      let error: string | null = null;
      const destinations =
        campaign.channel === 'PUSH'
          ? (await this.prisma.pushSubscription.findMany({ where: { customerId: recipient.customerId }, select: { id: true } })).map((s) => `push:${s.id}`)
          : [recipient.destination];
      for (const to of destinations) {
        const row = await this.prisma.notification.create({
          data: { audience: 'CUSTOMER', channel: campaign.channel, event: `campaign:${campaign.id}`, recipientId: recipient.customerId, destination: to.slice(0, 254), subject, body, href: campaign.url },
        });
        const delivered = await this.notifications.deliver(row.id, { channel: campaign.channel, to, subject, body, event: `campaign:${campaign.id}`, data: { ...data, ...this.templateData(campaign) }, url: campaign.url });
        ok ||= delivered;
        if (!delivered) error = (await this.prisma.notification.findUnique({ where: { id: row.id }, select: { error: true } }))?.error ?? 'Failed';
      }
      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: { status: ok ? 'SENT' : destinations.length ? 'FAILED' : 'SKIPPED', error: ok ? null : (error ?? 'No destination'), sentAt: ok ? new Date() : null },
      });
    }
    const counts = await this.prisma.campaignRecipient.groupBy({ by: ['status'], where: { campaignId: campaign.id }, _count: true });
    const count = (s: string) => counts.find((x) => x.status === s)?._count ?? 0;
    await this.prisma.campaign.update({ where: { id: campaign.id }, data: { sent: count('SENT'), failed: count('FAILED'), skipped: count('SKIPPED') } });
    return recipients.length;
  }

  private templateData(campaign: Campaign): Record<string, unknown> {
    return campaign.channel === 'WHATSAPP' && campaign.templateName
      ? { whatsappTemplate: { name: campaign.templateName, lang: campaign.templateLang, params: ['name', 'couponCode'].filter((k) => k !== 'couponCode' || campaign.couponCode) } }
      : {};
  }

  private validate(channel: CampaignChannel, dto: Partial<CampaignDto>) {
    if (channel === 'EMAIL' && !dto.subject?.trim()) throw new BadRequestException('Email campaigns need a subject');
    if (channel === 'PUSH' && !dto.subject?.trim()) throw new BadRequestException('Push campaigns need a title (subject)');
    if (channel === 'WHATSAPP' && !dto.templateName) {
      throw new BadRequestException('WhatsApp marketing messages must use an approved template: set templateName');
    }
    if (channel === 'SMS' && (dto.body?.length ?? 0) > 1000) throw new BadRequestException('SMS messages are limited to 1000 characters');
  }

  /* ------------------------- Abandoned carts ------------------------- */

  /** Job: sends the first and (optional) second reminder for idle bags of signed-in customers. */
  async remindAbandonedCarts(now: Date = new Date()): Promise<number> {
    const marketing = await this.settings.get('marketing');
    if (!marketing.abandonedCartEnabled) return 0;
    const firstCutoff = new Date(now.getTime() - marketing.abandonedCartDelayMinutes * 60_000);
    const secondCutoff = new Date(now.getTime() - marketing.abandonedCartSecondReminderHours * 3_600_000);
    const candidates = await this.prisma.cart.findMany({
      where: {
        customerId: { not: null },
        items: { some: {} },
        // Ignore bags left for more than a week.
        activityAt: { gte: new Date(now.getTime() - 7 * 86_400_000) },
        OR: [
          { reminderCount: 0, activityAt: { lte: firstCutoff } },
          ...(marketing.abandonedCartSecondReminderHours > 0 ? [{ reminderCount: 1, lastReminderAt: { lte: secondCutoff } }] : []),
        ],
      },
      include: { customer: true, items: { include: { variant: { select: { price: true } } } } },
      take: 200,
    });
    const store = await this.settings.get('store');
    const seo = await this.settings.get('seo');
    let sent = 0;
    for (const cart of candidates) {
      if (!cart.customer || cart.customer.status !== 'ACTIVE') continue;
      const step = cart.reminderCount + 1;
      const { count } = await this.prisma.cart.updateMany({
        where: { id: cart.id, reminderCount: cart.reminderCount },
        data: { reminderCount: step, lastReminderAt: now },
      });
      if (!count) continue; // another instance handled it
      const value = cart.items.reduce((sum, i) => sum + i.variant.price * i.quantity, 0);
      await this.prisma.cartReminder.create({ data: { cartId: cart.id, customerId: cart.customer.id, step, cartValue: value, sentAt: now } });
      const lastStep = step === 2 || marketing.abandonedCartSecondReminderHours === 0;
      await this.notifications.send('cart.abandoned', {
        audience: 'CUSTOMER',
        recipientId: cart.customer.id,
        // Reminders are marketing: respect consent per channel.
        email: cart.customer.newsletterOptIn ? cart.customer.email : null,
        phone: cart.customer.whatsappOptIn || cart.customer.smsOptIn ? cart.customer.phone : null,
        url: `${seo.siteUrl}/cart`,
        data: {
          name: cart.customer.name.split(' ')[0],
          itemCount: cart.items.reduce((s, i) => s + i.quantity, 0),
          total: formatRupees(value),
          cartUrl: `${seo.siteUrl}/cart`,
          couponCode: lastStep ? marketing.abandonedCartCouponCode : '',
          couponLine: lastStep && marketing.abandonedCartCouponCode ? `Use code ${marketing.abandonedCartCouponCode} at checkout.` : '',
          storeName: store.storeName,
        },
      });
      sent += 1;
    }
    return sent;
  }

  /** An order within 7 days of a reminder counts as a recovered cart. */
  private async markRecovered(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, select: { customerId: true, placedAt: true } });
    if (!order) return;
    await this.prisma.cartReminder.updateMany({
      where: { customerId: order.customerId, orderId: null, sentAt: { gte: new Date(order.placedAt.getTime() - 7 * 86_400_000), lte: order.placedAt } },
      data: { orderId, recoveredAt: new Date() },
    });
  }

  async abandonedCartStats(days = 30) {
    const since = new Date(Date.now() - days * 86_400_000);
    const [reminders, recovered] = await Promise.all([
      this.prisma.cartReminder.aggregate({ where: { sentAt: { gte: since } }, _count: true, _sum: { cartValue: true } }),
      this.prisma.cartReminder.findMany({ where: { sentAt: { gte: since }, orderId: { not: null } }, distinct: ['orderId'], select: { orderId: true } }),
    ]);
    const orders = await this.prisma.order.aggregate({ where: { id: { in: recovered.map((r) => r.orderId!) } }, _sum: { grandTotal: true } });
    return {
      days,
      remindersSent: reminders._count,
      cartValueReminded: reminders._sum.cartValue ?? 0,
      ordersRecovered: recovered.length,
      revenueRecovered: orders._sum.grandTotal ?? 0,
      recoveryRatePct: reminders._count ? Math.round((recovered.length / reminders._count) * 1000) / 10 : 0,
    };
  }

  /* ----------------------------- Referrals ----------------------------- */

  async myReferral(customerId: string) {
    let customer = await this.prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    for (let attempt = 0; !customer.referralCode && attempt < 5; attempt += 1) {
      try {
        customer = await this.prisma.customer.update({ where: { id: customerId }, data: { referralCode: referralCodeFor(customer.name) } });
      } catch {
        // code collision: try another
      }
    }
    const [marketing, seo, referrals] = await Promise.all([
      this.settings.get('marketing'),
      this.settings.get('seo'),
      this.prisma.referral.findMany({ where: { referrerId: customerId }, include: { referee: { select: { name: true } } }, orderBy: { createdAt: 'desc' } }),
    ]);
    return {
      enabled: marketing.referralEnabled,
      code: customer.referralCode,
      link: `${seo.siteUrl}/register?ref=${customer.referralCode}`,
      referrerPoints: marketing.referrerPoints,
      refereePoints: marketing.refereePoints,
      referrals: referrals.map((r) => ({ name: r.referee.name.split(' ')[0], status: r.status, createdAt: r.createdAt, rewardedAt: r.rewardedAt })),
      pointsEarned: referrals.filter((r) => r.status === 'REWARDED').length * marketing.referrerPoints,
    };
  }

  async referrals(query: { page: number; pageSize: number; status?: string }) {
    const where: Prisma.ReferralWhereInput = { status: query.status as never };
    const [rows, total] = await Promise.all([
      this.prisma.referral.findMany({
        where,
        include: { referrer: { select: { id: true, name: true, email: true } }, referee: { select: { id: true, name: true, email: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...skipTake(query),
      }),
      this.prisma.referral.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  /** The referee's first delivered order rewards the referrer (once). */
  private async rewardReferrer(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, select: { customerId: true, number: true } });
    if (!order) return;
    const marketing = await this.settings.get('marketing');
    await this.prisma.$transaction(async (tx) => {
      const referral = await tx.referral.findUnique({ where: { refereeId: order.customerId }, include: { referee: { select: { name: true } } } });
      if (!referral || referral.status !== 'PENDING') return;
      const { count } = await tx.referral.updateMany({ where: { id: referral.id, status: 'PENDING' }, data: { status: 'REWARDED', orderId, rewardedAt: new Date() } });
      if (!count || marketing.referrerPoints <= 0) return;
      await this.loyalty.post(tx, {
        customerId: referral.referrerId,
        type: 'EARN',
        points: marketing.referrerPoints,
        reason: `Referral reward: ${referral.referee.name.split(' ')[0]}'s first order ${order.number}`,
        orderId,
      });
    });
  }

  /* ------------------------------- Push -------------------------------- */

  async subscribePush(customerId: string | null, input: { endpoint: string; p256dh: string; auth: string }, userAgent: string) {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      update: { customerId, p256dh: input.p256dh, auth: input.auth, userAgent: userAgent.slice(0, 300), failures: 0 },
      create: { customerId, endpoint: input.endpoint, p256dh: input.p256dh, auth: input.auth, userAgent: userAgent.slice(0, 300) },
    });
    return { subscribed: true };
  }

  async unsubscribePush(endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint } });
  }
}
