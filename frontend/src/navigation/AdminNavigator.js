// Admin console (F10). Responsive: permanent deep-teal sidebar on desktop widths, slide-in drawer on
// phones. Detail pages live inside the drawer (hidden from the menu) so the sidebar stays put.
// Marigold counts appear only where something waits on an admin decision.
import { Pressable, StyleSheet, View } from 'react-native';
import { createDrawerNavigator, DrawerContentScrollView } from '@react-navigation/drawer';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../components/common/AppText';
import useResponsive from '../hooks/useResponsive';
import { useAuth } from '../context/AuthContext';
import { useAdminDashboard } from '../hooks/useAdmin';
import { colors, fontFamilyFor, radius, spacing } from '../theme';
import { useLanguage } from '../context/LanguageContext';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import { AdminCustomersScreen, AdminPartnersScreen, AdminStoresScreen } from '../screens/admin/AdminListsScreens';
import { AdminOrderDetailScreen, AdminStoreDetailScreen, AdminUserDetailScreen } from '../screens/admin/AdminDetailScreens';
import { AdminReportsScreen, AdminSettingsScreen } from '../screens/admin/AdminMoneyScreens';
import AdminBannersScreen from '../screens/admin/AdminBannersScreen';
import AdminCatalogueScreen from '../screens/admin/AdminCatalogueScreen';
import AdminProductScreen from '../screens/admin/AdminProductScreen';
import AdminApplicationScreen from '../screens/admin/AdminApplicationScreen';

const Drawer = createDrawerNavigator();

// [route, i18n key, icon, component, pendingKey]
const MENU = [
  ['AdminDashboard', 'dashboard', 'grid-outline', AdminDashboardScreen],
  ['AdminBanners', 'banners', 'images-outline', AdminBannersScreen],
  ['AdminProducts', 'products', 'pricetags-outline', AdminCatalogueScreen],
  ['AdminStores', 'shopkeepers', 'storefront-outline', AdminStoresScreen, 'stores'],
  ['AdminDelivery', 'delivery', 'bicycle-outline', AdminPartnersScreen, 'partners'],
  ['AdminCustomers', 'customers', 'people-outline', AdminCustomersScreen],
  ['AdminReports', 'reports', 'bar-chart-outline', AdminReportsScreen],
  ['AdminSettings', 'settings', 'settings-outline', AdminSettingsScreen],
];
// [route, component, menu entry that stays highlighted]. People and orders are reached from several lists.
const DETAILS = [
  ['AdminStoreDetail', AdminStoreDetailScreen, 'AdminStores'],
  ['AdminApplicationDetail', AdminApplicationScreen, 'AdminStores'],
  ['AdminProductDetail', AdminProductScreen, 'AdminProducts'],
  ['AdminUserDetail', AdminUserDetailScreen],
  ['AdminOrderDetail', AdminOrderDetailScreen],
];

function Sidebar({ state, navigation }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const dash = useAdminDashboard();
  const pending = dash.data?.pending || {};
  const current = state.routes[state.index]?.name;
  return (
    <DrawerContentScrollView contentContainerStyle={styles.sidebar} style={styles.sidebarBg}>
      <View style={styles.brand}>
        <AppText variant="h2" color={colors.textOnPrimary}>
          Apna Mart
        </AppText>
        <AppText variant="caption" color={colors.onPrimaryMuted}>
          {t('admin.console')}
        </AppText>
      </View>
      <View style={styles.items} accessibilityRole="menu">
        {MENU.map(([name, key, icon, , pendingKey]) => {
          const on = current === name || DETAILS.some(([d, , parent]) => d === current && parent === name);
          // Stores also waits on service-range change requests (Stores → Range requests tab).
          const count = pendingKey ? (pending[pendingKey] || 0) + (pendingKey === 'stores' ? pending.rangeRequests || 0 : 0) : 0;
          return (
            <Pressable
              key={name}
              onPress={() => navigation.navigate(name)}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: on }}
              accessibilityLabel={count ? `${t(`admin.${key}`)}, ${t('admin.waitingCount', { count })}` : t(`admin.${key}`)}
              style={({ pressed }) => [styles.item, on && styles.itemOn, pressed && styles.itemPressed]}
              testID={`admin-nav-${key}`}
            >
              <Ionicons name={on ? icon.replace('-outline', '') : icon} size={19} color={on ? colors.textOnPrimary : colors.onPrimaryMuted} />
              <AppText variant="bodyMedium" color={on ? colors.textOnPrimary : colors.onPrimaryMuted} style={styles.flex}>
                {t(`admin.${key}`)}
              </AppText>
              {count ? (
                <View style={styles.count}>
                  <AppText variant="micro" color={colors.dark}>
                    {count}
                  </AppText>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.footer}>
        <AppText variant="caption" color={colors.onPrimaryMuted} numberOfLines={1}>
          {user?.fullName}
        </AppText>
        <Pressable onPress={logout} accessibilityRole="button" style={styles.logout} testID="admin-logout">
          <Ionicons name="log-out-outline" size={16} color={colors.textOnPrimary} />
          <AppText variant="label" color={colors.textOnPrimary}>
            {t('profile.logout')}
          </AppText>
        </Pressable>
      </View>
    </DrawerContentScrollView>
  );
}

export default function AdminNavigator() {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const { isDesktop } = useResponsive();
  return (
    <Drawer.Navigator
      backBehavior="history"
      drawerContent={(props) => <Sidebar {...props} />}
      screenOptions={{
        headerShown: !isDesktop,
        drawerType: isDesktop ? 'permanent' : 'front',
        drawerStyle: { width: 248, backgroundColor: colors.headerBottom, borderRightWidth: 0 },
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { fontFamily: fontFamilyFor('bold', lang) },
        headerTintColor: colors.textPrimary,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      {MENU.map(([name, key, , component]) => (
        <Drawer.Screen key={name} name={name} component={component} options={{ title: t(`admin.${key}`) }} />
      ))}
      {DETAILS.map(([name, component]) => (
        <Drawer.Screen key={name} name={name} component={component} options={{ title: t('admin.details'), drawerItemStyle: { display: 'none' } }} />
      ))}
    </Drawer.Navigator>
  );
}

const styles = StyleSheet.create({
  sidebarBg: { backgroundColor: colors.headerBottom },
  sidebar: { flexGrow: 1, paddingHorizontal: spacing.md, paddingTop: spacing.lg },
  brand: { paddingHorizontal: spacing.sm, paddingBottom: spacing.xl },
  items: { gap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: 10, borderRadius: radius.sm },
  itemOn: { backgroundColor: colors.onPrimarySubtle },
  itemPressed: { backgroundColor: colors.onPrimarySubtle },
  flex: { flex: 1 },
  count: { minWidth: 22, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  footer: { marginTop: 'auto', paddingTop: spacing.xl, paddingHorizontal: spacing.sm, paddingBottom: spacing.lg, gap: spacing.sm },
  logout: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6 },
});
