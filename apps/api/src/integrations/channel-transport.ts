import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { NotificationChannel } from '@brightxstain/database';
import {
  ChannelNotConfiguredError,
  LogTransport,
  NotificationTransportHolder,
  type NotificationTransport,
  type OutboundMessage,
} from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { IntegrationError } from './adapter.js';
import { IntegrationsService } from './integrations.service.js';

const CHANNEL_INTEGRATION: Partial<Record<NotificationChannel, string>> = {
  EMAIL: 'email',
  SMS: 'sms',
  WHATSAPP: 'whatsapp',
  PUSH: 'push',
};

/**
 * Routes each notification channel to its integration (SendGrid, Twilio,
 * WhatsApp Cloud API, Web Push). Channels without an enabled integration fall
 * back to the log transport, which records the message as SKIPPED.
 */
@Injectable()
export class ChannelTransport implements NotificationTransport, OnModuleInit {
  private readonly fallback = new LogTransport();

  constructor(
    private readonly integrations: IntegrationsService,
    private readonly holder: NotificationTransportHolder,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.holder.set(this);
  }

  async deliver(message: OutboundMessage): Promise<void> {
    const key = CHANNEL_INTEGRATION[message.channel];
    if (!key || !(await this.integrations.isActive(key))) return this.fallback.deliver(message);

    let to = message.to;
    let subscriptionId: string | null = null;
    if (message.channel === 'PUSH') {
      subscriptionId = message.to.replace(/^push:/, '');
      const sub = await this.prisma.pushSubscription.findUnique({ where: { id: subscriptionId } });
      if (!sub) throw new ChannelNotConfiguredError('Push subscription no longer exists');
      to = JSON.stringify({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth });
    }
    let result;
    try {
      result = await this.integrations.run(key, 'message.send', { message: { ...message, to } }, { trigger: 'EVENT' });
    } catch (error) {
      if (subscriptionId) await this.prisma.pushSubscription.update({ where: { id: subscriptionId }, data: { failures: { increment: 1 } } }).catch(() => undefined);
      throw error instanceof IntegrationError ? new Error(error.message) : error;
    }
    if (subscriptionId) {
      if (result?.output['expired']) {
        await this.prisma.pushSubscription.delete({ where: { id: subscriptionId } }).catch(() => undefined);
        throw new Error('Browser unsubscribed (subscription removed)');
      }
      await this.prisma.pushSubscription.update({ where: { id: subscriptionId }, data: { lastUsedAt: new Date(), failures: 0 } }).catch(() => undefined);
    }
  }
}
