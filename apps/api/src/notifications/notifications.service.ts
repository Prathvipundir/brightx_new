import { Injectable, Logger } from '@nestjs/common';
import type { NotificationAudience, NotificationChannel } from '@brightxstain/database';
import { SettingsService } from '../configuration/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toText } from '../common/utils/text.js';

export interface OutboundMessage {
  channel: NotificationChannel;
  /** Email address, phone number, or `push:<subscriptionId>`. */
  to: string;
  subject: string;
  body: string;
  /** Event name, used to pick provider templates (e.g. WhatsApp). */
  event: string;
  data: Record<string, unknown>;
  url?: string | null;
}

/** No provider is configured for the channel: the message is recorded as SKIPPED, never as sent. */
export class ChannelNotConfiguredError extends Error {}

/**
 * Delivery mechanism for email/SMS/WhatsApp/push. The integrations module
 * installs a transport that routes each channel to its configured provider.
 */
export interface NotificationTransport {
  deliver(message: OutboundMessage): Promise<void>;
}

@Injectable()
export class LogTransport implements NotificationTransport {
  private readonly logger = new Logger('Notifications');
  deliver(message: OutboundMessage): Promise<void> {
    this.logger.log({ channel: message.channel, to: message.to, subject: message.subject }, 'No provider configured: message logged only');
    return Promise.reject(new ChannelNotConfiguredError(`No ${message.channel.toLowerCase()} provider configured (logged only)`));
  }
}

/** Indirection so the transport can be swapped at runtime/in tests without re-wiring the service. */
@Injectable()
export class NotificationTransportHolder {
  private transport: NotificationTransport = new LogTransport();
  get(): NotificationTransport {
    return this.transport;
  }
  set(transport: NotificationTransport): void {
    this.transport = transport;
  }
}

/** Replaces `{{ name }}` placeholders. Unknown placeholders render as empty strings. */
export function renderTemplate(text: string, data: Record<string, unknown>): string {
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, key: string) => {
    const value = key.split('.').reduce<unknown>(
      (current, part) => (current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined),
      data,
    );
    return toText(value);
  });
}

export interface SendInput {
  audience: NotificationAudience;
  recipientId?: string | null;
  email?: string | null;
  phone?: string | null;
  data: Record<string, unknown>;
  locale?: string;
  /** Link for push notifications. */
  url?: string | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly transport: NotificationTransportHolder,
  ) {}

  /**
   * Renders every active template for `event` and delivers it on its channel.
   * Never throws: a failed notification must not fail the business operation,
   * so failures are recorded on the notification row and logged.
   */
  async send(event: string, input: SendInput): Promise<void> {
    try {
      const store = await this.settings.get('store');
      const templates = await this.prisma.notificationTemplate.findMany({
        where: { event, status: 'ACTIVE', locale: input.locale ?? 'en-IN' },
      });
      const data = { storeName: store.storeName, supportEmail: store.supportEmail, ...input.data };
      for (const template of templates) {
        if (template.channel === 'PUSH') {
          await this.sendPush(event, input, renderTemplate(template.subject, data), renderTemplate(template.body, data), data);
          continue;
        }
        const destination =
          template.channel === 'EMAIL' ? input.email : ['SMS', 'WHATSAPP'].includes(template.channel) ? input.phone : null;
        const subject = renderTemplate(template.subject, data);
        const body = renderTemplate(template.body, data);
        const row = await this.prisma.notification.create({
          data: {
            audience: input.audience,
            channel: template.channel,
            event,
            recipientId: input.recipientId ?? null,
            destination: destination ?? null,
            subject,
            body,
            status: destination ? 'QUEUED' : 'SKIPPED',
            error: destination ? null : `No ${template.channel.toLowerCase()} destination`,
          },
        });
        if (!destination) continue;
        await this.deliver(row.id, { channel: template.channel, to: destination, subject, body, event, data, url: input.url });
      }
    } catch (error) {
      this.logger.error({ err: error, event }, 'Notification dispatch failed');
    }
  }

  /** Delivers one recorded notification and stores the outcome. Returns true when sent. */
  async deliver(notificationId: string, message: OutboundMessage): Promise<boolean> {
    try {
      await this.transport.get().deliver(message);
      await this.prisma.notification.update({ where: { id: notificationId }, data: { status: 'SENT', sentAt: new Date(), error: null } });
      return true;
    } catch (error) {
      const skipped = error instanceof ChannelNotConfiguredError;
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: { status: skipped ? 'SKIPPED' : 'FAILED', error: (error as Error).message.slice(0, 500) },
      });
      return false;
    }
  }

  /** One notification per browser the customer subscribed for push. */
  private async sendPush(event: string, input: SendInput, subject: string, body: string, data: Record<string, unknown>) {
    if (input.audience !== 'CUSTOMER' || !input.recipientId) return;
    const subscriptions = await this.prisma.pushSubscription.findMany({ where: { customerId: input.recipientId }, take: 10 });
    for (const sub of subscriptions) {
      const row = await this.prisma.notification.create({
        data: { audience: 'CUSTOMER', channel: 'PUSH', event, recipientId: input.recipientId, destination: `push:${sub.id}`, subject, body, href: input.url ?? null },
      });
      await this.deliver(row.id, { channel: 'PUSH', to: `push:${sub.id}`, subject, body, event, data, url: input.url });
    }
  }

  /** In-app notification for the admin dashboard bell (all staff). */
  async notifyStaff(input: { event: string; title: string; body: string; href?: string }): Promise<void> {
    try {
      await this.prisma.notification.create({
        data: {
          audience: 'STAFF',
          channel: 'IN_APP',
          event: input.event,
          subject: input.title,
          body: input.body,
          href: input.href ?? null,
          status: 'SENT',
          sentAt: new Date(),
        },
      });
    } catch (error) {
      this.logger.error({ err: error, event: input.event }, 'Staff notification failed');
    }
  }
}
