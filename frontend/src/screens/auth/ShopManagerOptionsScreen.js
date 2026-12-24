// Shop manager options, opened by "Sell on Apna Mart" on Landing: register a shop, or check an
// application that was already sent.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Header, OptionRow, Screen } from '../../components/common';
import { spacing } from '../../theme';

export default function ShopManagerOptionsScreen({ navigation }) {
  const { t } = useTranslation();
  return (
    <Screen scroll>
      <Header title={t('landing.sellCta')} back large={false} />
      <View style={styles.content}>
        <OptionRow icon="storefront-outline" label={t('landing.registerShopCta')} onPress={() => navigation.navigate('ShopkeeperRegister')} testID="shop-options-register" />
        <OptionRow icon="document-text-outline" label={t('landing.applicationStatusCta')} onPress={() => navigation.navigate('ShopApplicationStatus')} testID="shop-options-status" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingTop: spacing.xl },
});
