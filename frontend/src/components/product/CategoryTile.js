import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Badge from '../common/Badge';
import ImageWithFallback from '../common/ImageWithFallback';
import { colors, pastelFor, radius, spacing } from '../../theme';

/** 4-column category tile from the reference Home: pastel square, image, label below, optional badges. */
export default function CategoryTile({ id, name, imageUrl, fallbackIcon = 'leaf-outline', isNew = false, inCartCount = 0, onPress, width = '25%' }) {
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={name}
      style={({ pressed }) => [styles.wrap, { width, opacity: pressed ? 0.8 : 1 }]}
    >
      <View style={[styles.tile, { backgroundColor: pastelFor(id) }]}>
        <ImageWithFallback uri={imageUrl} style={styles.img} fallbackIcon={fallbackIcon} iconColor={colors.primaryDark} />
        {isNew ? <Badge label={t('product.new')} tone="danger" style={styles.badgeRight} /> : null}
        {inCartCount > 0 ? <Badge label={String(inCartCount)} icon="cart" tone="dark" style={styles.badgeRight} /> : null}
      </View>
      <AppText variant="caption" align="center" numberOfLines={1} style={styles.label}>
        {name}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.xs, alignItems: 'center' },
  tile: { width: '100%', aspectRatio: 1, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', maxWidth: 88 },
  img: { width: '72%', height: '72%' },
  badgeRight: { position: 'absolute', top: -6, right: -4 },
  label: { marginTop: spacing.xs, color: colors.textPrimary },
});
