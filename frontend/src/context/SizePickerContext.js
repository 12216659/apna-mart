// Opens the "choose a size" sheet for a product sold in several sizes (components/product/SizePickerProvider).
// null outside the customer app.
import { createContext, useContext } from 'react';

export const SizePickerContext = createContext(null);
/** (product, { fulfilment }) => opens the sheet. */
export const useSizePicker = () => useContext(SizePickerContext);
