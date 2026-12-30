// Home sits behind an order that was opened by its address (after paying, from a notification). Then no
// shopping location may be chosen yet, and nothing is loaded.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import { LanguageProvider } from '../context/LanguageContext';
import HomeScreen from '../screens/customer/home/HomeScreen';

jest.mock('../hooks/useCatalog', () => ({ useHome: () => ({ data: undefined, isLoading: false, error: null, refetch: () => {} }), usePopularSearches: () => ({ data: undefined }) }));
jest.mock('../hooks/useCartActions', () => () => ({}));
jest.mock('../context/LocationContext', () => ({ useLocation: () => ({ selected: null }) }));
jest.mock('../context/NotificationContext', () => ({ useNotifications: () => ({ unread: 0 }) }));
jest.mock('../context/CartContext', () => ({ useCart: () => ({ itemCount: 0 }) }));

it('asks for a location instead of crashing', async () => {
  const navigation = { navigate: jest.fn() };
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <LanguageProvider>
        <HomeScreen navigation={navigation} />
      </LanguageProvider>
    </SafeAreaProvider>,
  );
  await fireEvent.press(await screen.findByText('Choose location'));
  expect(navigation.navigate).toHaveBeenCalledWith('AddressList', { mode: 'select' });
});
