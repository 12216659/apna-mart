// Help & support (F11): common questions for the signed-in role. Answers describe how the app
// actually works today. Support contact details aren't decided yet, so none are shown.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Card, Header, InlineAlert, Screen, SectionHeader } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { colors, spacing } from '../../theme';

const FAQ = {
  customer: ['radius', 'manyStores', 'code', 'cancel', 'payment'],
  shopkeeper: ['accept', 'stock', 'blocked', 'commission'],
  delivery: ['offers', 'code', 'pay'],
};

function Question({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.item}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.q}>
        <AppText variant="bodyMedium" style={styles.flex}>
          {q}
        </AppText>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
      </Pressable>
      {open ? (
        <AppText variant="body" color={colors.textSecondary} style={styles.a}>
          {a}
        </AppText>
      ) : null}
    </View>
  );
}

/** params (optional): { orderNumber, storeName } when opened from an order. */
export default function HelpScreen({ route }) {
  const { orderNumber, storeName } = route?.params || {};
  const { t } = useTranslation();
  const { user } = useAuth();
  const role = FAQ[user?.role] ? user.role : 'customer';

  return (
    <Screen scroll>
      <Header title={t('profile.help')} back large={false} />
      {orderNumber ? (
        <Card tint={colors.primaryTint} testID="help-order">
          <AppText variant="h3">{t('help.aboutOrder', { number: orderNumber })}</AppText>
          <AppText variant="bodySm" color={colors.textSecondary} selectable>
            {t('help.aboutOrderBody', { store: storeName ?? '' })}
          </AppText>
        </Card>
      ) : null}
      <SectionHeader title={t('help.faq')} />
      <Card padded={false}>
        {FAQ[role].map((k) => (
          <Question key={k} q={t(`help.${role}.${k}.q`)} a={t(`help.${role}.${k}.a`)} />
        ))}
      </Card>
      <SectionHeader title={t('help.contact')} />
      <InlineAlert tone="info" message={t('help.contactSoon')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  q: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 52 },
  a: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  flex: { flex: 1 },
});
