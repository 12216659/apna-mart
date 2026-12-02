import { useTranslation } from 'react-i18next';

import Chip from '../common/Chip';

/**
 * Stock label from backend values only. `status`: 'in_stock' | 'low_stock' | 'out_of_stock'.
 * `available` is shown for low stock when the backend provides it.
 */
export default function StockBadge({ status, available }) {
  const { t } = useTranslation();
  if (status === 'out_of_stock') return <Chip label={t('product.outOfStock')} tone="danger" icon="close-circle-outline" />;
  if (status === 'low_stock') {
    return <Chip label={available != null ? t('product.lowStock', { count: available }) : t('product.inStock')} tone="accent" icon="alert-circle-outline" />;
  }
  if (status === 'in_stock') return <Chip label={t('product.inStock')} tone="primary" icon="checkmark-circle-outline" />;
  return null;
}
