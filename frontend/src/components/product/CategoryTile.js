import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Badge from '../common/Badge';
import ImageWithFallback from '../common/ImageWithFallback';
import PressableScale from '../common/PressableScale';
import { colors, pastelFor, radius, spacing } from '../../theme';

/** Category tile (identity v3): soft pastel rounded square with the product shot, two-line label, optional badges; springs on press. */
export default function CategoryTile({ id, name, imageUrl, fallbackIcon = 'leaf-outline', isNew = false, inCartCount = 0, onPress, width = '25%' }) {
  const { t } = useTranslation();
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={name} containerStyle={{ width }} style={styles.wrap}>
      <View style={[styles.tile, { backgroundColor: pastelFor(id) }]}>
        <ImageWithFallback uri={imageUrl} style={styles.img} fallbackIcon={fallbackIcon} iconColor={colors.primaryDark} />
        {isNew ? <Badge label={t('product.new')} tone="danger" style={styles.badgeRight} /> : null}
        {inCartCount > 0 ? <Badge label={String(inCartCount)} icon="cart" tone="dark" style={styles.badgeRight} /> : null}
      </View>
      <AppText variant="caption" weight="semibold" align="center" numberOfLines={2} style={styles.label}>
        {name}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.xs, alignItems: 'center' },
  tile: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 88,
  },
  img: { width: '82%', height: '82%' },
  badgeRight: { position: 'absolute', top: -6, right: -4 },
  label: {
    marginTop: 6,
    color: colors.textPrimary,
    minHeight: 32,
    lineHeight: 15,
  },
});
