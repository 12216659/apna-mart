// F1 stub so the "not onboarded" route works end to end. F2 replaces it with the 3-page onboarding.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Logo, Screen } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { colors, spacing } from '../../theme';

export default function OnboardingScreen({ navigation }) {
  const { t } = useTranslation();
  const { completeOnboarding } = useAuth();

  const finish = async () => {
    await completeOnboarding();
    navigation.replace('Landing');
  };

  return (
    <Screen>
      <View style={styles.center}>
        <Logo size={72} />
        <AppText variant="body" color={colors.textSecondary} align="center" style={styles.text}>
          {t('common.comingSoon', { phase: 'F2' })}
        </AppText>
      </View>
      <Button title={t('common.continue')} onPress={finish} style={styles.btn} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  text: { marginTop: spacing.lg },
  btn: { marginBottom: spacing.xl },
});
