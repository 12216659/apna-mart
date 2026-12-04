import { useTranslation } from 'react-i18next';

import Chip from '../common/Chip';

const TONE = {
  placed: 'info',
  confirmed: 'info',
  preparing: 'accent',
  ready: 'accent',
  ready_for_pickup: 'accent',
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

/** Order status pill. Unknown statuses from the backend are shown as-is in neutral tone. */
export default function StatusBadge({ status, audience = 'customer' }) {
  const { t } = useTranslation();
  if (!status) return null;
  const label = statusLabel(t, status, audience);
  return <Chip label={label} tone={TONE[status] || 'neutral'} />;
}
