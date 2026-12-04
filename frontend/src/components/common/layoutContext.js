import { createContext, useContext } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

/**
 * Shared layout facts so a brand Header can bleed edge-to-edge and under the status bar like the
 * Home header: `Screen` publishes its horizontal padding and the top inset it already applied.
 */
export const ScreenLayoutContext = createContext({ padX: 0, topInset: 0 });
export const useScreenLayout = () => useContext(ScreenLayoutContext);

/** True inside the green brand header: buttons, chips and icons switch to their on-green style. */
export const OnBrandContext = createContext(false);
export const useOnBrand = () => useContext(OnBrandContext);

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
/** Safe-area insets that fall back to zero outside a SafeAreaProvider (isolated renders, tests). */
export const useSafeInsets = () => useContext(SafeAreaInsetsContext) ?? NO_INSETS;
