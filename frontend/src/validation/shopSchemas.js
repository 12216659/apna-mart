// F7 shopkeeper form rules (mirror docs/API_CONTRACT_DRAFT.md; the backend re-validates).
// Messages are i18n keys.
import { z } from 'zod';

import { passwordsMatch, signupFields } from './authSchemas';
import { isValidIndianMobile } from '../utils/phone';

/** Store types offered at registration (codes sent to the backend). */
export const SHOP_CATEGORIES = ['grocery', 'supermarket', 'general', 'fruits_veg', 'dairy', 'bakery', 'meat_fish', 'pharmacy'];

export const shopRegisterSchema = z
  .object({
    ...signupFields,
    storeName: z.string().trim().min(2, 'shop.v.storeName').max(60, 'shop.v.storeName'),
    storeCategory: z.enum(SHOP_CATEGORIES, { message: 'shop.v.storeCategory' }),
    storeAddress: z.string().trim().min(8, 'shop.v.storeAddress').max(200, 'shop.v.storeAddress'),
  })
  .refine(...passwordsMatch);

// Number fields are typed as text in forms; these parse them strictly.
const money = (msg, { min = 1, max = 100000 } = {}) =>
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, msg)
    .transform(Number)
    .refine((n) => n >= min && n <= max, msg);
const optionalMoney = (msg) => z.union([z.literal(''), money(msg)]).transform((v) => (v === '' ? null : v));
const wholeNumber = (msg, { min = 0, max = 10000 } = {}) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, msg)
    .transform(Number)
    .refine((n) => n >= min && n <= max, msg);

export const productSchema = (creating) =>
  z
    .object({
      name: z.string().trim().min(2, 'shop.v.productName').max(80, 'shop.v.productName'),
      brand: z.string().trim().max(40, 'shop.v.brand'),
      unitLabel: z.string().trim().min(1, 'shop.v.unit').max(30, 'shop.v.unit'),
      categoryId: z.string().min(1, 'shop.v.category'),
      price: money('shop.v.price'),
      mrp: optionalMoney('shop.v.mrp'),
      description: z.string().trim().max(500, 'shop.v.description'),
      stock: creating ? wholeNumber('shop.v.stock') : z.any(),
      lowStockThreshold: wholeNumber('shop.v.threshold', { max: 1000 }),
      isActive: z.boolean(),
    })
    .refine((v) => v.mrp == null || v.mrp >= v.price, { path: ['mrp'], message: 'shop.v.mrpBelowPrice' });

export const STOCK_REASONS = ['restock', 'damaged', 'correction', 'returned', 'sold_offline'];
/** Reasons that remove stock; the others add it. */
export const REMOVING_REASONS = ['damaged', 'sold_offline'];

export const stockAdjustSchema = z.object({
  amount: wholeNumber('shop.v.amount', { min: 1, max: 10000 }),
  direction: z.enum(['add', 'remove']),
  reason: z.enum(STOCK_REASONS, { message: 'shop.v.reason' }),
  note: z.string().trim().max(120, 'shop.v.note'),
});

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'shop.v.time');
export const storeSettingsSchema = z
  .object({
    name: z.string().trim().min(2, 'shop.v.storeName').max(60, 'shop.v.storeName'),
    phone: z
      .string()
      .trim()
      .refine((v) => v === '' || isValidIndianMobile(v), 'validation.phoneInvalid'),
    minOrderAmount: wholeNumber('shop.v.minOrder', { max: 5000 }),
    hours: z.array(z.object({ day: z.string(), open: time, close: time, closed: z.boolean() })).length(7),
    deliveryAvailable: z.boolean(),
    deliveryFee: wholeNumber('shop.v.deliveryFee', { max: 200 }),
    deliveryDescription: z.string().trim().max(120, 'shop.v.deliveryDescription'),
    pickupAvailable: z.boolean(),
    pickupInstructions: z.string().trim().max(200, 'shop.v.pickupInstructions'),
  })
  .refine((v) => v.hours.every((h) => h.closed || h.open < h.close), { path: ['hours'], message: 'shop.v.hoursOrder' })
  .refine((v) => v.deliveryAvailable || v.pickupAvailable, { path: ['pickupAvailable'], message: 'shop.v.needOneMethod' });
