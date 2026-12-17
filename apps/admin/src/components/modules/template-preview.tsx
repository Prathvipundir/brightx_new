'use client';

import { useState } from 'react';
import { SegmentedControl } from '@/components/ui/controls';
import type { NotificationTemplate } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Example values for the variables the API fills in when it sends a notification. */
export const SAMPLE_VARIABLES: Record<string, string> = {
  name: 'Ananya',
  storeName: 'BrightX',
  orderNumber: 'BX-100045',
  total: '₹499',
  itemCount: '2',
  status: 'Shipped',
  carrier: 'Courier',
  awb: '1234567890',
  eta: 'Fri, 18 Dec',
  amount: '₹249',
  refundNote: 'The refund goes back to your original payment method.',
  returnNumber: 'RT-100012',
  points: '120',
  cartUrl: 'https://brightxstain.com/cart',
  couponLine: '',
};

const fill = (text: string, highlight: boolean) =>
  text.split(/(\{\{\s*\w+\s*\}\})/g).map((part, index) => {
    const match = part.match(/^\{\{\s*(\w+)\s*\}\}$/);
    if (!match) return part;
    const value = match[1]! in SAMPLE_VARIABLES ? SAMPLE_VARIABLES[match[1]!] : undefined;
    if (!highlight) return value ?? part;
    return (
      <mark
        key={index}
        className={cn(
          'rounded px-0.5',
          value !== undefined ? 'bg-accent-soft text-accent-text' : 'bg-danger-soft text-danger',
        )}
        title={value !== undefined ? `{{${match[1]}}}` : 'Unknown variable'}
      >
        {value ?? part}
      </mark>
    );
  });

/** Renders a notification template with sample data, styled for its channel. */
export function TemplatePreview({
  template,
}: {
  template: Pick<NotificationTemplate, 'channel' | 'subject' | 'body'>;
}) {
  const [showVars, setShowVars] = useState<'on' | 'off'>('on');
  const highlight = showVars === 'on';
  const variables = [
    ...new Set(
      (template.body.concat(template.subject).match(/\{\{\s*\w+\s*\}\}/g) ?? []).map((v) =>
        v.replace(/\s/g, ''),
      ),
    ),
  ];
  const unknown = variables.filter((v) => !(v.slice(2, -2) in SAMPLE_VARIABLES));

  return (
    <div className="grid gap-6 p-5 lg:grid-cols-[1fr_16rem]">
      <div>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-fg-3 text-xs">Preview with example values</p>
          <SegmentedControl
            size="sm"
            label="Highlight variables"
            value={showVars}
            onChange={setShowVars}
            options={[
              { value: 'on', label: 'Highlight' },
              { value: 'off', label: 'Plain' },
            ]}
          />
        </div>
        {template.channel === 'email' && (
          <div className="border-border overflow-hidden rounded-xl border">
            <div className="bg-surface-2 border-border space-y-0.5 border-b px-4 py-3 text-xs">
              <p className="text-fg-3">
                From <span className="text-fg-2">BrightX</span>
              </p>
              <p className="text-fg text-sm font-semibold">{fill(template.subject, highlight)}</p>
            </div>
            <div className="bg-surface px-6 py-6">
              <p className="text-accent-text mb-5 text-lg font-semibold tracking-tight">BrightX</p>
              <p className="text-fg-2 text-sm leading-relaxed whitespace-pre-line">
                {fill(template.body, highlight)}
              </p>
            </div>
          </div>
        )}
        {(template.channel === 'sms' || template.channel === 'whatsapp') && (
          <div className="bg-surface-2 rounded-2xl p-6">
            <div
              className={cn(
                'shadow-card max-w-sm rounded-2xl rounded-tl-sm px-4 py-3 text-sm leading-relaxed whitespace-pre-line',
                template.channel === 'whatsapp' ? 'bg-success-soft text-fg' : 'bg-surface text-fg',
              )}
            >
              {fill(template.body, highlight)}
            </div>
            <p className="text-fg-3 mt-2 text-xs">
              {template.channel === 'sms'
                ? `SMS · ${template.body.length}/160 characters`
                : 'WhatsApp · BrightX'}
            </p>
          </div>
        )}
        {template.channel === 'push' && (
          <div className="bg-surface-2 rounded-2xl p-6">
            <div className="bg-surface shadow-card flex max-w-sm gap-3 rounded-2xl p-3">
              <span className="bg-accent text-on-accent flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold">
                B
              </span>
              <div className="min-w-0 text-sm">
                <p className="text-fg font-semibold">{fill(template.subject, highlight)}</p>
                <p className="text-fg-2">{fill(template.body, highlight)}</p>
              </div>
            </div>
          </div>
        )}
      </div>
      <div>
        <h3 className="text-fg text-[13px] font-semibold">Variables used</h3>
        {variables.length === 0 && <p className="text-fg-3 mt-2 text-xs">None.</p>}
        <ul className="mt-2 space-y-1.5">
          {variables.map((v) => (
            <li key={v} className="flex items-center justify-between gap-2 text-xs">
              <code className="text-fg-2 font-mono">{v}</code>
              <span
                className={SAMPLE_VARIABLES[v.slice(2, -2)] ? 'text-fg-3 truncate' : 'text-danger'}
              >
                {SAMPLE_VARIABLES[v.slice(2, -2)] ?? 'unknown'}
              </span>
            </li>
          ))}
        </ul>
        {unknown.length > 0 && (
          <p className="text-danger mt-3 text-xs">
            Unknown variables are sent as-is. Check the spelling.
          </p>
        )}
      </div>
    </div>
  );
}
