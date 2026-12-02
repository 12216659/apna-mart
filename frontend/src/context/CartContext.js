// Mirror of the server cart so the header badge stays in sync on every screen.
// The cart itself lives on the backend; add/update/remove/clear + store-switch confirmation
// are wired to cartService in F6. Totals are always taken from the server response.
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const CartContext = createContext(null);

export function countItems(cart) {
  if (!cart?.items) return 0;
  return cart.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
}

export function CartProvider({ children }) {
  const [cart, setCart] = useState(null);

  const applyServerCart = useCallback((serverCart) => setCart(serverCart ?? null), []);
  const resetCart = useCallback(() => setCart(null), []);

  const value = useMemo(
    () => ({
      cart,
      itemCount: cart?.itemCount ?? countItems(cart),
      storeId: cart?.store?.id ?? cart?.storeId ?? null,
      applyServerCart,
      resetCart,
    }),
    [cart, applyServerCart, resetCart]
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
