// Mirror of the server cart so the header badge and store pages stay in sync everywhere.
// The cart lives on the backend; every action replaces local state with the server response
// (totals, prices and stock are never computed here).
//
// One cart PER store: adding from another store starts a second cart next to the first. Each store's
// cart is changed, checked out and ordered on its own, so every action names its store.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import * as cartService from '../services/cartService';
import { useAuth } from './AuthContext';
import { useLocation } from './LocationContext';
import { ROLES } from '../config/constants';

const CartContext = createContext(null);
const EMPTY = { shops: [], shopCount: 0, itemCount: 0, subtotal: 0 };
/** What cartFor() returns for a store with nothing in its cart. */
export const EMPTY_STORE_CART = Object.freeze({ id: null, items: [], itemCount: 0, subtotal: 0, store: null, fulfilment: null });
export const busyKey = (storeId, productId) => `${storeId}:${productId}`;

export function CartProvider({ children }) {
  const { user } = useAuth();
  const { selected } = useLocation();
  const [cart, setCart] = useState(EMPTY);
  const [busy, setBusy] = useState({}); // busyKey(store, product) → true while a call is in flight
  const [loadError, setLoadError] = useState(null);
  const isCustomer = user?.role === ROLES.CUSTOMER;
  const userId = user?.id;
  const latest = useRef(0);

  const apply = useCallback((serverCart) => setCart(serverCart && Array.isArray(serverCart.shops) ? serverCart : EMPTY), []);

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
    async (key, fn) => {
      setBusy((b) => ({ ...b, [key]: true }));
      latest.current += 1; // a mutation result supersedes any in-flight refresh
      try {
        const c = await fn();
        apply(c);
        return c;
      } finally {
        setBusy((b) => {
          const { [key]: _done, ...rest } = b;
          return rest;
        });
      }
    },
    [apply]
  );

  /** Adds one unit to that store's cart (created on the first add). */
  const addItem = useCallback(
    ({ storeId, productId, quantity = 1, fulfilment }) => track(busyKey(storeId, productId), () => cartService.addItem({ storeId, productId, quantity, fulfilment }, selected)),
    [track, selected]
  );

  const setQuantity = useCallback((storeId, productId, quantity) => track(busyKey(storeId, productId), () => cartService.setItemQuantity(storeId, productId, quantity)), [track]);
  const setFulfilment = useCallback((storeId, fulfilment) => track(busyKey(storeId, '__fulfilment'), () => cartService.setFulfilment(storeId, fulfilment)), [track]);
  const clearStore = useCallback((storeId) => track(busyKey(storeId, '__clear'), () => cartService.clearStoreCart(storeId)), [track]);

  /** One store's cart (an empty one when nothing from that store was added). */
  const cartFor = useCallback((storeId) => cart.shops.find((c) => c.store?.id === storeId) || EMPTY_STORE_CART, [cart]);
  const quantityOf = useCallback((storeId, productId) => cartFor(storeId).items.find((i) => i.productId === productId)?.quantity ?? 0, [cartFor]);

  const value = useMemo(
    () => ({
      shops: cart.shops,
      shopCount: cart.shopCount,
      itemCount: cart.itemCount,
      subtotal: cart.subtotal,
      loadError,
      busy,
      apply,
      refresh,
      addItem,
      setQuantity,
      setFulfilment,
      clearStore,
      cartFor,
      quantityOf,
    }),
    [cart, loadError, busy, apply, refresh, addItem, setQuantity, setFulfilment, clearStore, cartFor, quantityOf]
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
