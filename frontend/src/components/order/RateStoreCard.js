// Stars for the store of a finished order. One rating per order; tapping again changes it.
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Card, useToast } from '../common';
import { useRateOrder } from '../../hooks/useOrders';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

export default function RateStoreCard({ order, style }) {
  const { t } = useTranslation();
  const toast = useToast();
  const rate = useRateOrder();
  if (!order.canReview && !order.rating) return null;
  const shown = rate.isPending ? rate.variables.rating : order.rating || 0;

  const choose = async (rating) => {
    try {
      await rate.mutateAsync({ orderId: order.id, rating });
      toast.show(t('rating.thanks'), 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <Card style={style}>
      <AppText variant="h3">{t(order.rating ? 'rating.yours' : 'rating.title', { store: order.store.name })}</AppText>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            onPress={() => choose(n)}
            disabled={!order.canReview || rate.isPending}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={t('rating.stars', { count: n })}
            accessibilityState={{ selected: n === shown }}
            testID={`rate-${n}`}
          >
            <Ionicons name={n <= shown ? 'star' : 'star-outline'} size={34} color={n <= shown ? colors.accent : colors.textMuted} />
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
});
