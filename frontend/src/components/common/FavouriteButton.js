import { useTranslation } from 'react-i18next';

import IconButton from './IconButton';
import { colors } from '../../theme';

/**
 * Heart toggle for stores and products. State comes from the backend favourites list
 * (useFavourites); the parent passes `active` and `onToggle`.
 */
export default function FavouriteButton({ active, onToggle, name, variant = 'surface', size, disabled, style, testID }) {
  const { t } = useTranslation();
  return (
    <IconButton
      icon={active ? 'heart' : 'heart-outline'}
      color={active ? colors.danger : undefined}
      variant={variant}
      size={size}
      onPress={onToggle}
      disabled={disabled}
      style={style}
      testID={testID}
      accessibilityState={{ selected: Boolean(active) }}
      accessibilityLabel={active ? t('favourites.removeNamed', { name }) : t('favourites.addNamed', { name })}
    />
  );
}
