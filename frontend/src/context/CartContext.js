// Mirror of the server cart so the header badge and store pages stay in sync everywhere.
// The cart lives on the backend; every action replaces local state with the server response
// (totals, prices and stock are never computed here).
//
// One cart = one store: adding from another store resolves to { conflict: { currentStore, retry } }
// so the screen can ask "Replace cart?" BEFORE any call that replaces the cart.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import * as cartService from '../services/cartService';
import { useAuth } from './AuthContext';
import { useLocation } from './LocationContext';
import { ROLES } from '../config/constants';

const CartContext = createContext(null);
const EMPTY = { items: [], itemCount: 0, subtotal: 0, store: null, fulfilment: null };

export function countItems(cart) {
  if (!cart?.items) return 0;
  return cart.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
}

export function CartProvider({ children }) {
  const { user } = useAuth();
  const { selected } = useLocation();
  const [cart, setCart] = useState(EMPTY);
  const [busy, setBusy] = useState({}); // productId → true while a call is in flight
  const [loadError, setLoadError] = useState(null);
  const isCustomer = user?.role === ROLES.CUSTOMER;
  const userId = user?.id;
  const latest = useRef(0);

  const apply = useCallback((serverCart) => setCart(serverCart && Array.isArray(serverCart.items) ? serverCart : EMPTY), []);

  const refresh = useCallback(async () => {
    const id = ++latest.current;
    try {
      const c = await cartService.getCart();
      if (id === latest.current) {
        apply(c);
        setLoadError(null);
      }
      return c;
    } catch (e) {
      if (id === latest.current) setLoadError(e);
      throw e;
    }
  }, [apply]);

  // Load on login (customers only); clear on logout.
  useEffect(() => {
    let alive = true;
    if (!isCustomer || !userId) {
      Promise.resolve().then(() => alive && apply(EMPTY));
      return () => {
        alive = false;
      };
    }
    Promise.resolve()
      .then(refresh)
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isCustomer, userId, refresh, apply]);

  const track = useCallback(
    async (productId, fn) => {
      setBusy((b) => ({ ...b, [productId]: true }));
      latest.current += 1; // a mutation result supersedes any in-flight refresh
      try {
        const c = await fn();
        apply(c);
        return c;
      } finally {
        setBusy((b) => {
          const { [productId]: _done, ...rest } = b;
          return rest;
        });
      }
    },
    [apply]
  );

  /** Adds one unit. Resolves { conflict } instead of throwing when another store's cart exists. */
  const addItem = useCallback(
    async ({ storeId, productId, quantity = 1, fulfilment }) => {
      try {
        await track(productId, () => cartService.addItem({ storeId, productId, quantity, fulfilment }, selected));
        return { ok: true };
      } catch (e) {
        if (e?.code === 'CART_STORE_CONFLICT') {
          return {
            conflict: {
              currentStore: e.details?.currentStore ?? null,
              replace: () => track(productId, () => cartService.addItem({ storeId, productId, quantity, fulfilment, replaceCart: true }, selected)),
            },
          };
        }
        throw e;
      }
    },
    [track, selected]
  );

  const setQuantity = useCallback((productId, quantity) => track(productId, () => cartService.setItemQuantity(productId, quantity)), [track]);
  const setFulfilment = useCallback((fulfilment) => track('__fulfilment', () => cartService.setFulfilment(fulfilment)), [track]);
  const clear = useCallback(() => track('__clear', () => cartService.clearCart()), [track]);

  /** Quantity of a product in the cart – 0 when the cart belongs to a different store. */
  const quantityOf = useCallback(
    (productId, storeId) => {
      if (storeId && cart.store?.id !== storeId) return 0;
      return cart.items.find((i) => i.productId === productId)?.quantity ?? 0;
    },
    [cart]
  );

  const value = useMemo(
    () => ({
      cart,
      itemCount: cart.itemCount ?? countItems(cart),
      subtotal: cart.subtotal ?? 0,
      storeId: cart.store?.id ?? null,
      loadError,
      busy,
      refresh,
      addItem,
      setQuantity,
      setFulfilment,
      clear,
      quantityOf,
    }),
    [cart, loadError, busy, refresh, addItem, setQuantity, setFulfilment, clear, quantityOf]
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
