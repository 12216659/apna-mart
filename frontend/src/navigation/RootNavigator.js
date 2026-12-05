// Decides which navigator is mounted from AuthContext. Exactly one role navigator can exist at a
// time, so a user can never reach another role's screens (deep links included). The backend still
// enforces authorisation on every request.
import { useCallback, useState } from 'react';

import { useAuth } from '../context/AuthContext';
import { ROLES } from '../config/constants';
import SplashScreen from '../screens/auth/SplashScreen';
import PendingApprovalScreen from '../screens/shared/PendingApprovalScreen';
import ChangePasswordNavigator from './ChangePasswordNavigator';
import AuthNavigator from './AuthNavigator';
import CustomerNavigator from './CustomerNavigator';
import ShopkeeperNavigator from './ShopkeeperNavigator';
import DeliveryNavigator from './DeliveryNavigator';
import AdminNavigator from './AdminNavigator';
import { selectNavigator } from './selectNavigator';

const BY_ROLE = {
  [ROLES.CUSTOMER]: CustomerNavigator,
  [ROLES.SHOPKEEPER]: ShopkeeperNavigator,
  [ROLES.DELIVERY]: DeliveryNavigator,
  [ROLES.ADMIN]: AdminNavigator,
};

export default function RootNavigator() {
  const auth = useAuth();
  const [splashDone, setSplashDone] = useState(false);
  const onSplashFinish = useCallback(() => setSplashDone(true), []);
  const which = selectNavigator({ ...auth, splashDone });

  if (which === 'splash') return <SplashScreen onFinish={onSplashFinish} />;
  if (which === 'auth') return <AuthNavigator onboarded={auth.onboarded} />;
  if (which === 'changePassword') return <ChangePasswordNavigator />;
  if (which === 'pending') return <PendingApprovalScreen />;
  const RoleNavigator = BY_ROLE[which];
  return <RoleNavigator key={which} />;
}
