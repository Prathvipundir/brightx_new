export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent';

/** One place that decides how every status value in the admin is labelled and coloured. */
const STATUS: Record<string, [string, Tone]> = {
  active: ['Active', 'success'],
  inactive: ['Inactive', 'neutral'],
  draft: ['Draft', 'neutral'],
  archived: ['Archived', 'neutral'],
  hidden: ['Hidden', 'neutral'],
  enabled: ['Enabled', 'success'],
  disabled: ['Disabled', 'neutral'],
  blocked: ['Blocked', 'danger'],
  suspended: ['Suspended', 'danger'],
  invited: ['Invited', 'info'],
  // orders
  pending: ['Pending', 'warning'],
  confirmed: ['Confirmed', 'info'],
  processing: ['Processing', 'info'],
  packed: ['Packed', 'accent'],
  shipped: ['Shipped', 'accent'],
  delivered: ['Delivered', 'success'],
  cancelled: ['Cancelled', 'neutral'],
  returned: ['Returned', 'warning'],
  // payments
  paid: ['Paid', 'success'],
  captured: ['Captured', 'success'],
  authorized: ['Authorised', 'info'],
  processed: ['Processed', 'success'],
  failed: ['Failed', 'danger'],
  refunded: ['Refunded', 'neutral'],
  'partially-refunded': ['Part refunded', 'warning'],
  // fulfilment & shipments
  'label-created': ['Label created', 'neutral'],
  'picked-up': ['Picked up', 'info'],
  'in-transit': ['In transit', 'accent'],
  'out-for-delivery': ['Out for delivery', 'info'],
  rto: ['RTO', 'danger'],
  exception: ['Exception', 'danger'],
  // returns
  requested: ['Requested', 'warning'],
  approved: ['Approved', 'success'],
  rejected: ['Rejected', 'danger'],
  received: ['Received', 'info'],
  closed: ['Closed', 'neutral'],
  // coupons, campaigns, cms
  scheduled: ['Scheduled', 'info'],
  expired: ['Expired', 'neutral'],
  running: ['Running', 'success'],
  paused: ['Paused', 'warning'],
  completed: ['Completed', 'neutral'],
  published: ['Published', 'success'],
  // reviews
  flagged: ['Flagged', 'danger'],
  // integrations
  connected: ['Connected', 'success'],
  error: ['Error', 'danger'],
  disconnected: ['Disconnected', 'neutral'],
  success: ['Success', 'success'],
  partial: ['Partial', 'warning'],
  // stock
  'in-stock': ['In stock', 'success'],
  'low-stock': ['Low stock', 'warning'],
  'out-of-stock': ['Out of stock', 'danger'],
  // customers
  new: ['New', 'info'],
  regular: ['Regular', 'neutral'],
  vip: ['VIP', 'accent'],
  'at-risk': ['At risk', 'warning'],
  live: ['Live', 'success'],
  test: ['Test', 'warning'],
};

export function statusMeta(value: string): { label: string; tone: Tone } {
  const entry = STATUS[value];
  if (entry) return { label: entry[0], tone: entry[1] };
  return {
    label: value ? value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, ' ') : '—',
    tone: 'neutral',
  };
}
