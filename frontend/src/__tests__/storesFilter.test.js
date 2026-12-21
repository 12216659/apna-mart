// Stores tab: one filter button opens the category list; the choice goes into route params.
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import { LanguageProvider } from '../context/LanguageContext';
import { useNearbyStores } from '../hooks/useCatalog';
import NearbyStoresScreen from '../screens/customer/stores/NearbyStoresScreen';

jest.mock('../hooks/useCatalog', () => ({
  flattenPages: () => [],
  useCategories: () => ({ data: [{ id: 'dairy', name: 'Dairy & Eggs' }, { id: 'snacks', name: 'Snacks' }] }),
  useNearbyStores: jest.fn(() => ({ data: undefined, isLoading: false, error: null, refetch: jest.fn() })),
}));
jest.mock('../components/common/CartButton', () => () => null);

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const open = async (params = {}) => {
  const navigation = { setParams: jest.fn(), navigate: jest.fn() };
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <LanguageProvider>
        <NearbyStoresScreen navigation={navigation} route={{ params }} />
      </LanguageProvider>
    </SafeAreaProvider>
  );
  return { view, navigation };
};

it('keeps categories behind the filter button and applies the chosen one', async () => {
  const { view, navigation } = await open();
  expect(view.queryByText('Snacks')).toBeNull();
  await fireEvent.press(view.getByTestId('stores-filter'));
  await fireEvent.press(view.getByTestId('stores-filter-snacks'));
  expect(navigation.setParams).toHaveBeenCalledWith({ categoryId: 'snacks' });
  expect(view.queryByTestId('stores-filter-snacks')).toBeNull();
});

it('shows a category it was opened with, and "All" clears it', async () => {
  const { view, navigation } = await open({ categoryId: 'dairy' });
  expect(view.getByText('Dairy & Eggs')).toBeTruthy();
  expect(useNearbyStores).toHaveBeenLastCalledWith({ categoryId: 'dairy' });
  await fireEvent.press(view.getByTestId('stores-filter'));
  await fireEvent.press(view.getByTestId('stores-filter-all'));
  expect(navigation.setParams).toHaveBeenCalledWith({ categoryId: undefined });
});
