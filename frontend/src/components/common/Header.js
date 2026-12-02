import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import IconButton from './IconButton';
import { colors, spacing } from '../../theme';

/**
 * Screen header in the reference style: large left-aligned title (optional light second line,
 * like "Groceries / Collections"), circular white back button, right-side actions slot.
 */
export default function Header({ title, subtitle, back = false, onBack, right, large = true, style }) {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const canGoBack = back && (onBack || navigation.canGoBack());

  return (
    <View style={[styles.row, style]}>
      {canGoBack ? (
        <IconButton
          icon="chevron-back"
          accessibilityLabel={t('common.back')}
          onPress={onBack || (() => navigation.goBack())}
          style={styles.back}
        />
      ) : null}
      <View style={styles.titles}>
        {title ? (
          <AppText variant={large ? 'display' : 'h2'} numberOfLines={1} accessibilityRole="header">
            {title}
          </AppText>
        ) : null}
        {subtitle ? (
          <AppText variant={large ? 'displayLight' : 'bodySm'} color={large ? colors.textPrimary : colors.textSecondary} numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  back: { marginRight: spacing.md },
  titles: { flex: 1 },
  right: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginLeft: spacing.sm },
});
