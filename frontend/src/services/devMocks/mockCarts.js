// DEV-ONLY cart storage: one cart per shop for every customer (docs/API_CONTRACT_DRAFT.md § Cart).
// Each shop's cart is checked out on its own and becomes its own order.

/**
 * The customer's carts as { [storeId]: cart }, keyed by shop. Use inOrder() to list them.
 * Mock data saved before multi-shop carts held a single cart object; it is converted here once.
 */
export function cartsOf(db, userId) {
  db.carts = db.carts || {};
  const saved = db.carts[userId];
  if (saved && Array.isArray(saved.items)) db.carts[userId] = saved.items.length ? { [saved.storeId]: saved } : {};
  else if (!saved) db.carts[userId] = {};
  return db.carts[userId];
}

/** Opens a cart; `seq` keeps the order the shops were added in (objects sort number-like keys such as store ids). */
export const newCart = (carts, userId, storeId, fulfilment) => ({ id: `cart_${userId}_${storeId}`, storeId, fulfilment, items: [], seq: Math.max(0, ...Object.values(carts).map((c) => c.seq || 0)) + 1 });
export const inOrder = (carts) => Object.values(carts).sort((a, b) => (a.seq || 0) - (b.seq || 0));

/** Puts an order's items back into that shop's cart (unpaid order). Never lowers what is there now. */
export function restoreCart(db, order) {
  const carts = cartsOf(db, order.userId);
  const cart = (carts[order.store.id] = carts[order.store.id] || newCart(carts, order.userId, order.store.id, order.fulfilment));
  order.items.forEach((it) => {
    const line = cart.items.find((i) => i.productId === it.productId);
    if (line) line.quantity = Math.max(line.quantity, it.quantity);
    else cart.items.push({ productId: it.productId, quantity: it.quantity });
  });
}
