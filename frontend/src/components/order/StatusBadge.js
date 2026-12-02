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

/** Order status pill. Unknown statuses from the backend are shown as-is in neutral tone. */
export default function StatusBadge({ status }) {
  const { t } = useTranslation();
  if (!status) return null;
  const label = t(`order.status.${status}`, { defaultValue: status.replace(/_/g, ' ') });
  return <Chip label={label} tone={TONE[status] || 'neutral'} />;
}
