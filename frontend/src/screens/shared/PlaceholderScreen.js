// Temporary route target used by the F1 navigators. Each phase replaces these with real screens.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, CartButton, EmptyState, Header, Screen } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { spacing } from '../../theme';

export default function PlaceholderScreen({ title, phase, back = false, cart = false }) {
  const { t } = useTranslation();
  const { isPreview, user, logout } = useAuth();
  // Shop/delivery/admin apps have no profile screen until F7–F10: offer logout on their tab roots.
  const showLogout = !back && !isPreview && user && user.role !== 'customer';
  const label = t(title, { defaultValue: title });

  return (
    <Screen>
      <Header title={label} large={!back} back={back} right={cart ? <CartButton /> : null} />
      <View style={styles.body}>
        <EmptyState icon="construct-outline" title={label} body={t('common.comingSoon', { phase: phase || '—' })} />
        {isPreview && !back ? (
          <View style={styles.preview}>
            <AppText variant="caption" align="center">
              {t('dev.devOnly')}
            </AppText>
            <Button title={t('dev.exitPreview')} variant="outline" onPress={logout} />
          </View>
        ) : null}
        {showLogout ? <Button title={t('profile.logout')} variant="ghost" icon="log-out-outline" onPress={logout} style={styles.logout} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  preview: { gap: spacing.sm, paddingBottom: spacing.lg },
  logout: { marginBottom: spacing.lg },
});
