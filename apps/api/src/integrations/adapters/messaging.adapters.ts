import { IntegrationError, str, type AdapterContext, type IntegrationAdapter } from '../adapter.js';
import { encryptPushPayload, vapidAuthorization } from '../webpush.js';

/** Indian mobile numbers to E.164 digits (91XXXXXXXXXX). Pure. */
export function toE164India(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  throw new IntegrationError(`"${phone}" is not a valid mobile number`, false);
}

export interface ChannelMessage {
  to: string;
  subject: string;
  body: string;
  /** Event name (order.shipped, campaign:<id>, …) for template mapping. */
  event: string;
  data: Record<string, unknown>;
  url?: string | null;
}

/* ------------------------------- WhatsApp ------------------------------- */

interface TemplateMapping {
  name: string;
  lang?: string;
  /** Data keys for the body variables {{1}}, {{2}}, … in order. */
  params?: string[];
}

export const whatsappAdapter: IntegrationAdapter = {
  key: 'whatsapp',
  name: 'WhatsApp Business (Cloud API)',
  category: 'MESSAGING',
  description: 'Order updates and campaigns on WhatsApp through Meta’s Cloud API, using approved message templates.',
  docsUrl: 'https://developers.facebook.com/docs/whatsapp/cloud-api',
  sandbox: { supported: true, notes: 'Meta’s test phone number can message up to 5 verified recipients for free. Use it in Sandbox mode.' },
  webhookPath: '/integrations/whatsapp/webhook',
  fields: [
    { key: 'phoneNumberId', label: 'Phone number ID', type: 'text', required: true },
    { key: 'accessToken', label: 'Access token', type: 'text', secret: true, required: true, help: 'A System User token with whatsapp_business_messaging permission.' },
    { key: 'appSecret', label: 'App secret', type: 'text', secret: true, required: true, help: 'Verifies the X-Hub-Signature-256 of delivery webhooks.' },
    { key: 'verifyToken', label: 'Webhook verify token', type: 'text', secret: true, required: true },
    { key: 'graphVersion', label: 'Graph API version', type: 'text', placeholder: 'v23.0' },
    {
      key: 'templates',
      label: 'Templates by event (JSON)',
      type: 'json',
      help: 'e.g. {"order.placed":{"name":"order_confirmed","lang":"en","params":["name","orderNumber","total"]}}. Messages without a template are sent as text, which WhatsApp only delivers inside a 24-hour customer service window.',
    },
  ],
  operations: [{ key: 'message.send', label: 'Send message', description: 'Sends one WhatsApp message.', manual: false }],
  async testConnection(ctx) {
    const version = str(ctx.config['graphVersion']) || 'v23.0';
    const res = await ctx.http<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>({
      url: `https://graph.facebook.com/${version}/${encodeURIComponent(ctx.require('phoneNumberId'))}?fields=display_phone_number,verified_name,quality_rating`,
      headers: { Authorization: `Bearer ${ctx.require('accessToken')}` },
    });
    return { ok: true, message: `Connected: ${res.data.verified_name ?? ''} ${res.data.display_phone_number ?? ''}`.trim(), details: { quality: res.data.quality_rating } };
  },
  async run(ctx, operation, input) {
    if (operation !== 'message.send') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const message = input['message'] as ChannelMessage;
    const version = str(ctx.config['graphVersion']) || 'v23.0';
    let templates: Record<string, TemplateMapping> = {};
    try {
      templates = typeof ctx.config['templates'] === 'string' ? (JSON.parse(ctx.config['templates']) as Record<string, TemplateMapping>) : ((ctx.config['templates'] as Record<string, TemplateMapping>) ?? {});
    } catch {
      throw new IntegrationError('Templates configuration is not valid JSON', false);
    }
    const mapping = (message.data['whatsappTemplate'] as TemplateMapping | undefined) ?? templates[message.event];
    const to = toE164India(message.to);
    const body = mapping
      ? {
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: {
            name: mapping.name,
            language: { code: mapping.lang ?? 'en' },
            ...(mapping.params?.length
              ? { components: [{ type: 'body', parameters: mapping.params.map((key) => ({ type: 'text', text: str(message.data[key]) || '-' })) }] }
              : {}),
          },
        }
      : { messaging_product: 'whatsapp', to, type: 'text', text: { body: message.body.slice(0, 4096), preview_url: false } };
    const res = await ctx.http<{ messages?: { id: string }[] }>({
      method: 'POST',
      url: `https://graph.facebook.com/${version}/${encodeURIComponent(ctx.require('phoneNumberId'))}/messages`,
      headers: { Authorization: `Bearer ${ctx.require('accessToken')}` },
      body,
    });
    return { itemsTotal: 1, itemsSucceeded: 1, message: `WhatsApp message accepted (${res.data.messages?.[0]?.id ?? 'no id'})`, output: { providerId: res.data.messages?.[0]?.id } };
  },
};

/* --------------------------------- SMS ---------------------------------- */

export const twilioAdapter: IntegrationAdapter = {
  key: 'sms',
  name: 'SMS (Twilio)',
  category: 'MESSAGING',
  description: 'Transactional and promotional SMS through Twilio Programmable Messaging.',
  docsUrl: 'https://www.twilio.com/docs/messaging/api/message-resource',
  sandbox: { supported: true, notes: 'Use Twilio test credentials in Sandbox mode: requests are validated but no SMS is sent or billed. Indian traffic also needs DLT registration of your sender and templates.' },
  fields: [
    { key: 'accountSid', label: 'Account SID', type: 'text', required: true, placeholder: 'AC…' },
    { key: 'authToken', label: 'Auth token', type: 'text', secret: true, required: true },
    { key: 'from', label: 'Sender (number or Messaging Service SID)', type: 'text', required: true, placeholder: '+1… or MG…' },
  ],
  operations: [{ key: 'message.send', label: 'Send SMS', description: 'Sends one SMS.', manual: false }],
  async testConnection(ctx) {
    const sid = ctx.require('accountSid');
    const res = await ctx.http<{ friendly_name?: string; status?: string }>({
      url: `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}.json`,
      headers: { Authorization: twilioAuth(ctx) },
    });
    return { ok: res.data.status !== 'suspended', message: `Twilio account "${res.data.friendly_name ?? sid}" is ${res.data.status ?? 'active'}` };
  },
  async run(ctx, operation, input) {
    if (operation !== 'message.send') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const message = input['message'] as ChannelMessage;
    const from = ctx.require('from');
    const params = new URLSearchParams({ To: `+${toE164India(message.to)}`, Body: message.body.slice(0, 1600) });
    params.set(from.startsWith('MG') ? 'MessagingServiceSid' : 'From', from);
    const res = await ctx.http<{ sid: string; status: string }>({
      method: 'POST',
      url: `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(ctx.require('accountSid'))}/Messages.json`,
      headers: { Authorization: twilioAuth(ctx) },
      body: params,
    });
    return { itemsTotal: 1, itemsSucceeded: 1, message: `SMS ${res.data.status} (${res.data.sid})`, output: { providerId: res.data.sid } };
  },
};

const twilioAuth = (ctx: AdapterContext) => `Basic ${Buffer.from(`${ctx.require('accountSid')}:${ctx.require('authToken')}`).toString('base64')}`;

/* -------------------------------- Email --------------------------------- */

export const sendgridAdapter: IntegrationAdapter = {
  key: 'email',
  name: 'Email (SendGrid)',
  category: 'MESSAGING',
  description: 'Transactional email and email campaigns through the SendGrid v3 Mail Send API.',
  docsUrl: 'https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send',
  sandbox: { supported: true, notes: 'Sandbox mode turns on SendGrid’s sandbox_mode: messages are validated and accepted, never delivered.' },
  fields: [
    { key: 'apiKey', label: 'API key', type: 'text', secret: true, required: true, help: 'Needs the Mail Send permission.' },
    { key: 'fromEmail', label: 'From address', type: 'email', required: true, help: 'Must be a verified sender or on an authenticated domain.' },
    { key: 'fromName', label: 'From name', type: 'text' },
    { key: 'replyTo', label: 'Reply-to address', type: 'email' },
  ],
  operations: [{ key: 'message.send', label: 'Send email', description: 'Sends one email.', manual: false }],
  async testConnection(ctx) {
    const res = await ctx.http<{ scopes?: string[] }>({ url: 'https://api.sendgrid.com/v3/scopes', headers: { Authorization: `Bearer ${ctx.require('apiKey')}` } });
    const scopes = res.data.scopes ?? [];
    return scopes.includes('mail.send')
      ? { ok: true, message: 'API key is valid and can send mail' }
      : { ok: false, message: 'API key is valid but lacks the Mail Send permission' };
  },
  async run(ctx, operation, input) {
    if (operation !== 'message.send') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const message = input['message'] as ChannelMessage;
    const html = message.body
      .split(/\n{2,}/)
      .map((p) => `<p>${p.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]!).replace(/\n/g, '<br>')}</p>`)
      .join('');
    const res = await ctx.http({
      method: 'POST',
      url: 'https://api.sendgrid.com/v3/mail/send',
      headers: { Authorization: `Bearer ${ctx.require('apiKey')}` },
      body: {
        personalizations: [{ to: [{ email: message.to }] }],
        from: { email: ctx.require('fromEmail'), ...(str(ctx.config['fromName']) ? { name: str(ctx.config['fromName']) } : {}) },
        ...(str(ctx.config['replyTo']) ? { reply_to: { email: str(ctx.config['replyTo']) } } : {}),
        subject: message.subject || '(no subject)',
        content: [
          { type: 'text/plain', value: message.body },
          { type: 'text/html', value: html },
        ],
        ...(ctx.mode === 'SANDBOX' ? { mail_settings: { sandbox_mode: { enable: true } } } : {}),
      },
    });
    return {
      itemsTotal: 1,
      itemsSucceeded: 1,
      message: `${ctx.mode === 'SANDBOX' ? 'Validated (sandbox, not delivered)' : 'Accepted'}: ${message.subject}`,
      output: { providerId: res.headers.get('x-message-id') },
    };
  },
};

/* --------------------------------- Push --------------------------------- */

export const webPushAdapter: IntegrationAdapter = {
  key: 'push',
  name: 'Web push notifications',
  category: 'MESSAGING',
  description: 'Browser push notifications (VAPID, standard Web Push) for order updates and campaigns. No third-party account needed.',
  docsUrl: 'https://web.dev/articles/push-notifications-overview',
  sandbox: { supported: false, notes: 'Push goes straight to the browser vendors’ push services; test by subscribing your own browser on the storefront.' },
  fields: [
    { key: 'publicKey', label: 'VAPID public key', type: 'text', required: true, public: true, help: 'Use “Generate keys” to create a pair.' },
    { key: 'privateKey', label: 'VAPID private key', type: 'text', secret: true, required: true },
    { key: 'subject', label: 'Contact (mailto: or https:)', type: 'text', required: true, placeholder: 'mailto:care@example.com' },
  ],
  operations: [{ key: 'message.send', label: 'Send push', description: 'Pushes one notification to one browser subscription.', manual: false }],
  testConnection(ctx) {
    const publicKey = ctx.require('publicKey');
    const subject = ctx.require('subject');
    if (!/^(mailto:|https:)/.test(subject)) return Promise.resolve({ ok: false, message: 'Contact must start with mailto: or https:' });
    // Proves the key pair is usable by signing a VAPID token locally.
    vapidAuthorization('https://fcm.googleapis.com/fcm/send/test', { publicKey, privateKey: ctx.require('privateKey') }, subject);
    return Promise.resolve({ ok: true, message: 'VAPID keys are valid. Subscribe a browser on the storefront to receive pushes.' });
  },
  async run(ctx, operation, input) {
    if (operation !== 'message.send') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const message = input['message'] as ChannelMessage;
    const subscription = JSON.parse(message.to) as { endpoint: string; p256dh: string; auth: string };
    const payload = JSON.stringify({ title: message.subject, body: message.body.slice(0, 300), url: message.url ?? '/' });
    const res = await ctx.http({
      method: 'POST',
      url: subscription.endpoint,
      headers: {
        Authorization: vapidAuthorization(subscription.endpoint, { publicKey: ctx.require('publicKey'), privateKey: ctx.require('privateKey') }, ctx.require('subject')),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'normal',
      },
      body: encryptPushPayload(payload, subscription),
      acceptStatus: [404, 410],
    });
    if (res.status === 404 || res.status === 410) {
      return { itemsTotal: 1, itemsFailed: 1, message: 'Subscription expired', output: { expired: true } };
    }
    return { itemsTotal: 1, itemsSucceeded: 1, message: 'Push accepted' };
  },
};
