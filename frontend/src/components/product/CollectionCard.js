import { Pressable, StyleSheet, View } from 'react-native';

import AppText from '../common/AppText';
import IconButton from '../common/IconButton';
import ImageWithFallback from '../common/ImageWithFallback';
import { colors, pastelFor, radius, spacing } from '../../theme';

/**
 * Tall pastel card from the reference "Groceries Collections" masonry grid.
 * Used for categories (no price) and products (price + dark cart button).
 * `tall` alternates heights to create the staggered layout.
 */
export default function CollectionCard({ id, title, imageUrl, fallbackIcon = 'basket-outline', priceLabel, onPress, onAction, actionLabel, actionIcon = 'cart-outline', tall = false }) {
  return (
    <View style={[styles.card, { backgroundColor: pastelFor(id), height: tall ? 236 : 196 }]}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <AppText variant="label" numberOfLines={2} style={styles.title}>
          {title}
        </AppText>
        <View style={styles.imgWrap}>
          <ImageWithFallback uri={imageUrl} style={styles.img} fallbackIcon={fallbackIcon} iconSize={44} iconColor={colors.primaryDark} />
        </View>
      </Pressable>
      <View style={styles.footer}>
        <AppText variant="label" color={colors.textPrimary} style={styles.price}>
          {priceLabel || ''}
        </AppText>
        {onAction ? (
          <IconButton icon={actionIcon} variant="dark" size={32} rounded="square" onPress={onAction} accessibilityLabel={actionLabel || title} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, padding: spacing.md, marginBottom: spacing.md },
  main: { flex: 1 },
  pressed: { opacity: 0.85 },
  title: { fontSize: 13 },
  imgWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.sm },
  img: { width: '90%', height: '100%' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  price: { flex: 1 },
});
