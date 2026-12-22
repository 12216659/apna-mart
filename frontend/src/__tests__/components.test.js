import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import i18n from '../i18n';
import { LanguageProvider } from '../context/LanguageContext';
import { CartProvider } from '../context/CartContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import Button from '../components/common/Button';
import QuantityStepper from '../components/product/QuantityStepper';
import StoreCard from '../components/store/StoreCard';
import PriceBreakdown from '../components/order/PriceBreakdown';
import CartButton from '../components/common/CartButton';
import ErrorState from '../components/common/ErrorState';
import LanguageMenu from '../components/common/LanguageMenu';

import { ERROR_CODES } from '../config/errorCodes';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const wrap = async (ui) => render(<LanguageProvider><AuthProvider><LocationProvider><CartProvider>{ui}</CartProvider></LocationProvider></AuthProvider></LanguageProvider>);

describe('components', () => {
  it('Button fires onPress and is blocked while loading', async () => {
    const onPress = jest.fn();
    const { rerender } = await wrap(<Button title="Place Order" onPress={onPress} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Place Order' }));
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(<LanguageProvider><AuthProvider><LocationProvider><CartProvider><Button title="Place Order" onPress={onPress} loading /></CartProvider></LocationProvider></AuthProvider></LanguageProvider>);
    await fireEvent.press(await screen.findByRole('button', { name: 'Place Order' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('QuantityStepper disables + at backend max', async () => {
    const inc = jest.fn();
    await wrap(<QuantityStepper value={3} max={3} onIncrement={inc} onDecrement={() => {}} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Increase quantity' }));
    expect(inc).not.toHaveBeenCalled();
  });

  it('QuantityStepper keeps taps made while a change is saving and sends them one by one', async () => {
    const inc = jest.fn();
    let finish; // the cart call in flight completes: quantity +1, saving ends (as CartContext does)
    function Cart() {
      const [qty, setQty] = useState(1);
      const [busy, setBusy] = useState(true); // the first + is already saving
      finish = () => {
        setQty((q) => q + 1);
        setBusy(false);
      };
      const onIncrement = () => {
        inc();
        setBusy(true);
      };
      return <QuantityStepper value={qty} max={10} busy={busy} onIncrement={onIncrement} onDecrement={() => {}} />;
    }
    await wrap(<Cart />);
    const plus = await screen.findByRole('button', { name: 'Increase quantity' });
    await fireEvent.press(plus);
    await fireEvent.press(plus);
    expect(inc).not.toHaveBeenCalled(); // nothing new starts while saving
    await act(async () => finish());
    expect(inc).toHaveBeenCalledTimes(1); // first kept tap sent
    await act(async () => finish());
    expect(inc).toHaveBeenCalledTimes(2); // second kept tap sent
    await act(async () => finish());
    expect(inc).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText('Quantity 4')).toBeTruthy(); // 1 + the saving tap + 2 kept taps
  });

  it('StoreCard hides rating and ETA when backend does not send them', async () => {
    await wrap(<StoreCard name="Sri Lakshmi Kirana" distanceMetres={250} isOpen />);
    expect(await screen.findByText('Sri Lakshmi Kirana')).toBeTruthy();
    expect(screen.queryByText(/★|\(\d+\)/)).toBeNull();
    expect(screen.getByText(/250 m/)).toBeTruthy();
    expect(screen.getByText('Open')).toBeTruthy();
  });

  it('PriceBreakdown renders backend totals verbatim', async () => {
    await wrap(<PriceBreakdown lines={[{ key: 'subtotal', amount: 100 }, { key: 'deliveryFee', amount: 15 }]} total={999} />);
    expect(await screen.findByText('₹999')).toBeTruthy(); // not 115: the UI never recomputes totals
  });

  it('CartButton shows the cart count with an accessible label', async () => {
    await wrap(<CartButton onPress={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Cart, 0 items' })).toBeTruthy();
  });

  it('ErrorState shows translated offline text and retry', async () => {
    const retry = jest.fn();
    await wrap(<ErrorState error={{ code: ERROR_CODES.NETWORK }} onRetry={retry} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
    expect(screen.getByText(/offline/i)).toBeTruthy();
  });

  it('LanguageMenu opens from the ⋮ button and switches language', async () => {
    await wrap(<LanguageMenu />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Language' }));
    await fireEvent.press(await screen.findByRole('menuitem', { name: 'తెలుగు' }));
    expect(i18n.language).toBe('te');
    expect(await screen.findByRole('button', { name: 'భాష' })).toBeTruthy();
    await i18n.changeLanguage('en');
  });
});
