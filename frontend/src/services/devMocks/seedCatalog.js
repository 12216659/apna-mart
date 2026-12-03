// DEV-ONLY catalogue for the mock backend: categories, products, banners and per-store
// prices/stock. Values are illustrative sample data for development screens only.
import { SEED_STORES } from './seedStores';

export const SEED_CATEGORIES = [
  { id: 'cat_veg', slug: 'vegetables-fruits', name: 'Vegetables & Fruits', imageUrl: null, isNew: false },
  { id: 'cat_dairy', slug: 'dairy-eggs', name: 'Dairy & Eggs', imageUrl: null, isNew: false },
  { id: 'cat_staples', slug: 'atta-rice-dal', name: 'Atta, Rice & Dal', imageUrl: null, isNew: false },
  { id: 'cat_oil', slug: 'oil-ghee-masala', name: 'Oil, Ghee & Masala', imageUrl: null, isNew: false },
  { id: 'cat_snacks', slug: 'snacks', name: 'Snacks & Biscuits', imageUrl: null, isNew: true },
  { id: 'cat_bev', slug: 'beverages', name: 'Beverages', imageUrl: null, isNew: false },
  { id: 'cat_bakery', slug: 'bakery', name: 'Bakery', imageUrl: null, isNew: false },
  { id: 'cat_home', slug: 'household', name: 'Household & Cleaning', imageUrl: null, isNew: false },
];

// [productId, categoryId, name, brand, unitLabel, basePrice, mrp]
const P = [
  ['p_tomato', 'cat_veg', 'Tomato', null, '1 kg', 32, 40],
  ['p_onion', 'cat_veg', 'Onion', null, '1 kg', 38, 45],
  ['p_potato', 'cat_veg', 'Potato', null, '1 kg', 30, 35],
  ['p_banana', 'cat_veg', 'Banana (Robusta)', null, '6 pcs', 42, 50],
  ['p_apple', 'cat_veg', 'Apple (Shimla)', null, '4 pcs', 120, 140],
  ['p_coriander', 'cat_veg', 'Coriander Leaves', null, '1 bunch', 10, 15],
  ['p_milk', 'cat_dairy', 'Toned Milk', 'Vijaya', '500 ml', 28, 28],
  ['p_curd', 'cat_dairy', 'Curd', 'Heritage', '500 g', 35, 38],
  ['p_paneer', 'cat_dairy', 'Fresh Paneer', 'Amul', '200 g', 90, 95],
  ['p_eggs', 'cat_dairy', 'Eggs', null, '12 pcs', 84, 90],
  ['p_atta', 'cat_staples', 'Whole Wheat Atta', 'Aashirvaad', '5 kg', 245, 275],
  ['p_rice', 'cat_staples', 'Sona Masoori Rice', null, '5 kg', 340, 380],
  ['p_toordal', 'cat_staples', 'Toor Dal', 'Tata Sampann', '1 kg', 165, 180],
  ['p_sugar', 'cat_staples', 'Sugar', null, '1 kg', 46, 50],
  ['p_oil', 'cat_oil', 'Sunflower Oil', 'Freedom', '1 L', 145, 160],
  ['p_ghee', 'cat_oil', 'Cow Ghee', 'Heritage', '500 ml', 330, 350],
  ['p_turmeric', 'cat_oil', 'Turmeric Powder', 'Everest', '100 g', 32, 35],
  ['p_chips', 'cat_snacks', 'Potato Chips (Classic Salted)', "Lay's", '52 g', 20, 20],
  ['p_biscuit', 'cat_snacks', 'Marie Gold Biscuits', 'Britannia', '250 g', 40, 42],
  ['p_namkeen', 'cat_snacks', 'Aloo Bhujia', 'Haldiram', '200 g', 55, 60],
  ['p_tea', 'cat_bev', 'Tea Powder', 'Red Label', '250 g', 140, 150],
  ['p_coffee', 'cat_bev', 'Instant Coffee', 'Bru', '100 g', 175, 190],
  ['p_juice', 'cat_bev', 'Mixed Fruit Juice', 'Real', '1 L', 110, 120],
  ['p_bread', 'cat_bakery', 'Milk Bread', 'Modern', '400 g', 40, 45],
  ['p_rusk', 'cat_bakery', 'Suji Rusk', null, '300 g', 45, 50],
  ['p_dish', 'cat_home', 'Dishwash Bar', 'Vim', '3 x 200 g', 60, 66],
  ['p_detergent', 'cat_home', 'Detergent Powder', 'Surf Excel', '1 kg', 135, 150],
  ['p_floor', 'cat_home', 'Floor Cleaner', 'Lizol', '500 ml', 105, 116],
];

export const SEED_PRODUCTS = P.map(([id, categoryId, name, brand, unitLabel, base, mrp]) => ({
  id,
  categoryId,
  name,
  brand,
  unitLabel,
  base,
  mrp,
  description: `${brand ? `${brand} ` : ''}${name}, ${unitLabel}. Sample product description for development.`,
}));

export const SEED_BANNERS = [
  { id: 'bn_veg', title: 'Fresh vegetables daily', subtitle: 'From kirana stores near you', imageUrl: null, tone: 'green', target: { type: 'category', id: 'cat_veg' } },
  { id: 'bn_staples', title: 'Stock up on staples', subtitle: 'Atta, rice & dal at store prices', imageUrl: null, tone: 'orange', target: { type: 'category', id: 'cat_staples' } },
];

export const POPULAR_SEARCHES = ['milk', 'tomato', 'atta', 'eggs', 'bread', 'onion'];

// Deterministic per-store variation so each store has its own prices and stock.
function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function buildInventory() {
  const inv = [];
  SEED_STORES.forEach((store, si) => {
    SEED_PRODUCTS.forEach((p) => {
      const h = hash(`${store.id}:${p.id}`);
      if (h % 7 === 0 && si !== 1) return; // some stores don't stock some products
      const delta = (h % 9) - 4; // -4..+4
      const price = Math.max(5, Math.min(p.mrp, p.base + delta));
      const qty = h % 11 === 0 ? 0 : h % 5 === 0 ? 3 : 10 + (h % 40);
      inv.push({ id: `sp_${store.id}_${p.id}`, storeId: store.id, productId: p.id, price, availableQuantity: qty });
    });
  });
  return inv;
}
