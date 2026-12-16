import { useTranslation } from 'react-i18next';

import Chip from '../common/Chip';

const TONE = {
  pending_payment: 'accent',
  placed: 'info',
  confirmed: 'info',
  preparing: 'accent',
  ready: 'accent',
  ready_for_pickup: 'accent',
  pickup_verified: 'primary',
  assigned: 'accent',
  picked_up: 'primary',
  out_for_delivery: 'primary',
  delivered: 'primary',
  collected: 'primary',
  cancelled: 'danger',
  rejected: 'danger',
};

/** Label key for a status as one panel words it (`shop`: "New order", "Collected"…; default: customer). */
export function statusLabel(t, status, audience = 'customer') {
  const base = t(`order.status.${status}`, { defaultValue: status.replace(/_/g, ' ') });
  return audience === 'shop' ? t(`order.shopStatus.${status}`, { defaultValue: base }) : base;
}

/** Store pickup: once the shop has verified the pickup OTP (order still "ready"), both panels say "Pickup verified". */
export const shownStatus = (status, pickupVerified) => (status === 'ready_for_pickup' && pickupVerified ? 'pickup_verified' : status);

/** Order status pill. Unknown statuses from the backend are shown as-is in neutral tone. */
export default function StatusBadge({ status: rawStatus, audience = 'customer', pickupVerified = false }) {
  const { t } = useTranslation();
  if (!rawStatus) return null;
  const status = shownStatus(rawStatus, pickupVerified);
  const label = statusLabel(t, status, audience);
  return <Chip label={label} tone={TONE[status] || 'neutral'} />;
}
