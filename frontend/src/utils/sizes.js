// Products sold in several sizes: the backend lists them in `variants` (empty = one size only).

/** The product as one of its sizes: that size's id, price and stock; the rest is shared. */
export const asSize = (product, size) => ({ ...product, ...size, variants: [] });
/** The product as the very size it is, so "Add" adds that one without asking. */
export const onlyThisSize = (product) => ({ ...product, variants: [] });
/** True when a size in stock costs more than the one shown, so its price reads "from ₹95". */
export const hasHigherPrices = ({ variants = [], price }) =>
  variants.some((v) => v.price > price) && variants.every((v) => v.price >= price || v.stockStatus === 'out_of_stock');
