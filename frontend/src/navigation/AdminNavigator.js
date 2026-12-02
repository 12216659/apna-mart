import { createDrawerNavigator } from '@react-navigation/drawer';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';

import useResponsive from '../hooks/useResponsive';
import { colors, fontFamilyFor } from '../theme';
import { useLanguage } from '../context/LanguageContext';
import { placeholder } from './placeholder';

const Drawer = createDrawerNavigator();

const ITEMS = [
  ['AdminDashboard', 'dashboard', 'grid-outline'],
  ['AdminCustomers', 'customers', 'people-outline'],
  ['AdminStores', 'stores', 'storefront-outline'],
  ['AdminOrders', 'orders', 'receipt-outline'],
  ['AdminDelivery', 'delivery', 'bicycle-outline'],
  ['AdminProducts', 'products', 'pricetags-outline'],
  ['AdminCommissions', 'commissions', 'cash-outline'],
  ['AdminReports', 'reports', 'bar-chart-outline'],
  ['AdminSettings', 'settings', 'settings-outline'],
];

/** Responsive admin: permanent sidebar on desktop widths, slide-in drawer on phones. */
export default function AdminNavigator() {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const { isDesktop } = useResponsive();
  return (
    <Drawer.Navigator
      screenOptions={{
        headerShown: !isDesktop,
        drawerType: isDesktop ? 'permanent' : 'front',
        drawerActiveTintColor: colors.primary,
        drawerActiveBackgroundColor: colors.primaryTint,
        drawerInactiveTintColor: colors.textSecondary,
        drawerLabelStyle: { fontFamily: fontFamilyFor('semibold', lang) },
        drawerStyle: { width: 260, backgroundColor: colors.surface },
        headerTitleStyle: { fontFamily: fontFamilyFor('bold', lang) },
        headerTintColor: colors.textPrimary,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      {ITEMS.map(([name, key, icon]) => (
        <Drawer.Screen
          key={name}
          name={name}
          component={placeholder(name, `admin.${key}`, 'F10')}
          options={{
            title: t(`admin.${key}`),
            drawerIcon: ({ color, size }) => <Ionicons name={icon} color={color} size={size} />,
          }}
        />
      ))}
    </Drawer.Navigator>
  );
}
