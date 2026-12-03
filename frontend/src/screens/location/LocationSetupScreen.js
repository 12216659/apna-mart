// First-run location step for customers (shown until a shopping location is chosen).
// Works with permission granted, denied or blocked – manual search is always available.
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, Illustration, InlineAlert, Screen } from '../../components/common';
import RadiusNotice from '../../components/store/RadiusNotice';
import { useLocation } from '../../context/LocationContext';
import { useAddresses, useDeviceLocation } from '../../hooks/useLocationData';
import { ADDRESS_ICONS, formatAddress, shortLabel } from '../../utils/address';
import { colors, spacing } from '../../theme';

export function goToShopping(navigation) {
  const inStack = navigation.getState()?.routes?.some((r) => r.name === 'CustomerTabs');
  if (inStack) navigation.navigate('CustomerTabs');
  else navigation.reset({ index: 0, routes: [{ name: 'CustomerTabs' }] });
}

export default function LocationSetupScreen({ navigation }) {
  const { t } = useTranslation();
  const { setDraftPick, setLocation } = useLocation();
  const { locate, locating, PERMISSION } = useDeviceLocation();
  const addresses = useAddresses();
  const [problem, setProblem] = useState(null); // { message, settings? }

  const useCurrent = async () => {
    setProblem(null);
    try {
      const pos = await locate();
      setDraftPick(pos);
      navigation.navigate('LocationPicker', { mode: 'select' });
    } catch (e) {
      if (e.permission === PERMISSION.BLOCKED) setProblem({ message: t('location.permissionBlocked'), settings: true });
      else if (e.permission) setProblem({ message: t('location.permissionDenied') });
      else if (e.reason === 'services_off') setProblem({ message: t('location.servicesOff') });
      else setProblem({ message: t('location.timeout') });
    }
  };

  const searchManually = () => {
    setDraftPick(null);
    navigation.navigate('LocationPicker', { mode: 'select' });
  };

  const pickSaved = async (a) => {
    await setLocation({ latitude: a.latitude, longitude: a.longitude, label: shortLabel(a), addressId: a.id });
    goToShopping(navigation);
  };

  const saved = addresses.data || [];

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.hero}>
        <Illustration scene="stores" size={210} />
        <AppText variant="h1" align="center" style={styles.title} accessibilityRole="header">
          {t('location.setupTitle')}
        </AppText>
        <AppText variant="body" color={colors.textSecondary} align="center" style={styles.body}>
          {t('location.setupBody')}
        </AppText>
      </View>

      <InlineAlert message={problem?.message} tone="warning">
        {problem?.settings ? (
          <Button title={t('location.openSettings')} variant="ghost" size="sm" fullWidth={false} onPress={() => Linking.openSettings()} style={styles.settings} />
        ) : null}
      </InlineAlert>

      <View style={styles.actions}>
        <Button title={locating ? t('location.locating') : t('location.useCurrent')} icon="navigate" onPress={useCurrent} loading={locating} testID="location-use-current" />
        <Button title={t('location.searchManually')} icon="search" variant="outline" onPress={searchManually} testID="location-search" />
      </View>
      <RadiusNotice style={styles.notice} />

      {saved.length ? (
        <View style={styles.saved}>
          <AppText variant="label" color={colors.textSecondary} style={styles.savedTitle}>
            {t('location.savedTitle')}
          </AppText>
          {saved.slice(0, 3).map((a) => (
            <Card key={a.id} onPress={() => pickSaved(a)} style={styles.savedCard} accessibilityLabel={formatAddress(a)}>
              <Ionicons name={ADDRESS_ICONS[a.type] || 'location-outline'} size={20} color={colors.primary} />
              <View style={styles.flex}>
                <AppText variant="bodyMedium">{t(`address.types.${a.type}`)}</AppText>
                <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
                  {formatAddress(a)}
                </AppText>
              </View>
            </Card>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: spacing.xxl, paddingBottom: spacing.xl },
  title: { marginTop: spacing.xl },
  body: { marginTop: spacing.sm, maxWidth: 360 },
  actions: { gap: spacing.md },
  settings: { marginTop: spacing.xs, marginLeft: -spacing.md },
  notice: { marginTop: spacing.lg },
  saved: { marginTop: spacing.xxl },
  savedTitle: { marginBottom: spacing.sm },
  savedCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm, padding: spacing.md },
  flex: { flex: 1 },
});
