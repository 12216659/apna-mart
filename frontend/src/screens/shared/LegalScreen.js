// Privacy policy / Terms of service (F11). The real legal text must come from the business;
// until then the screen says plainly that it's a draft summary of what the app does with data,
// rather than inventing binding terms. Route param `doc`: 'privacy' | 'terms'.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Header, InlineAlert, Screen } from '../../components/common';
import { spacing } from '../../theme';

const SECTIONS = {
  privacy: ['collect', 'location', 'use', 'share', 'choices'],
  terms: ['service', 'orders', 'payment', 'accounts'],
};

export default function LegalScreen({ route }) {
  const { t } = useTranslation();
  const doc = route?.params?.doc === 'terms' ? 'terms' : 'privacy';

  return (
    <Screen scroll>
      <Header title={t(doc === 'terms' ? 'profile.terms' : 'profile.privacy')} back large={false} />
      <InlineAlert tone="warning" message={t('legal.draft')} />
      {SECTIONS[doc].map((k) => (
        <View key={k} style={styles.section}>
          <AppText variant="h3">{t(`legal.${doc}.${k}.title`)}</AppText>
          <AppText variant="body" style={styles.body}>
            {t(`legal.${doc}.${k}.body`)}
          </AppText>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.xl },
  body: { marginTop: spacing.sm },
});
