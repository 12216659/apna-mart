// F1 version: brand header + entry points + dev tools. F2 builds the full conversion-focused landing.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, Chip, Logo, Screen, SectionHeader } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import env from '../../config/env';
import { LANGUAGES, ROLES } from '../../config/constants';
import { colors, spacing } from '../../theme';

export default function LandingScreen({ navigation }) {
  const { t } = useTranslation();
  const { previewRole } = useAuth();
  const { lang, changeLanguage } = useLanguage();

  return (
    <Screen scroll>
      <View style={styles.langRow}>
        {LANGUAGES.map((l) => (
          <Chip key={l.code} label={l.label} selected={lang === l.code} onPress={() => changeLanguage(l.code)} />
        ))}
      </View>
      <View style={styles.hero}>
        <Logo size={80} showTagline />
        <AppText variant="body" color={colors.textSecondary} align="center" style={styles.note}>
          {t('dev.landingPlaceholder')}
        </AppText>
      </View>
      <View style={styles.actions}>
        <Button title={t('auth.login')} onPress={() => navigation.navigate('Login')} />
        <Button title={t('auth.signup')} variant="outline" onPress={() => navigation.navigate('Signup')} />
        <View style={styles.row}>
          <Button title={t('roles.shopkeeper')} variant="ghost" size="sm" fullWidth={false} onPress={() => navigation.navigate('ShopkeeperRegister')} />
          <Button title={t('roles.delivery')} variant="ghost" size="sm" fullWidth={false} onPress={() => navigation.navigate('DeliveryRegister')} />
        </View>
      </View>

      {env.enableDevTools ? (
        <Card style={styles.dev} tint={colors.accentTint}>
          <SectionHeader title={t('dev.title')} style={styles.devHeader} />
          <AppText variant="caption" color={colors.textSecondary} style={styles.devNote}>
            {t('dev.devOnly')}
          </AppText>
          <View style={styles.devButtons}>
            <Button title={t('dev.gallery')} variant="dark" icon="color-palette-outline" onPress={() => navigation.navigate('DevGallery')} />
            {Object.values(ROLES).map((role) => (
              <Button
                key={role}
                title={t('dev.previewRole', { role: t(`roles.${role}`) })}
                variant="outline"
                size="sm"
                onPress={() => previewRole(role)}
                testID={`preview-${role}`}
              />
            ))}
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  langRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, paddingTop: spacing.md },
  hero: { alignItems: 'center', paddingVertical: spacing.xxxl },
  note: { marginTop: spacing.lg, maxWidth: 320 },
  actions: { gap: spacing.md },
  row: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  dev: { marginTop: spacing.xxl },
  devHeader: { marginTop: 0 },
  devNote: { marginBottom: spacing.md },
  devButtons: { gap: spacing.sm },
});
