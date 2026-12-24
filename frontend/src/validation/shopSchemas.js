// F7 shopkeeper form rules (mirror docs/API_CONTRACT_DRAFT.md; the backend re-validates).
// Messages are i18n keys.
import { z } from 'zod';

import { isValidIndianMobile, sanitizePhoneInput } from '../utils/phone';
import { gstinProblem } from '../utils/gstin';
import { citiesOf, INDIAN_STATES } from '../utils/indianPlaces';

/** Store types offered at registration (codes sent to the backend). */
export const SHOP_CATEGORIES = ['grocery', 'supermarket', 'general', 'fruits_veg', 'dairy', 'bakery', 'meat_fish', 'pharmacy'];

/** Store service ranges in metres (the backend sends which ones the admin currently allows). */
export const SERVICE_RANGES = [100, 200, 300, 400, 500, 750, 1000, 2000, 3000, 5000];

const optionalText = (re, msg) =>
  z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v === '' || re.test(v), msg);

/** "City not listed": the seller types the city instead (cityName). */
export const CITY_OTHER = '__other__';

// Seller registration limits (the backend applies the same ones).
export const REG_LIMITS = { fullName: 20, storeName: 30, addressLine: 30, area: 40, cityName: 40 };
const LETTERS = /^[\p{L}\p{M} ]+$/u;
const STORE_NAME_CHARS = /^[\p{L}\p{M}\p{N} .,&'’()\-/#@+]+$/u;
const CITY_CHARS = /^[\p{L}\p{M} .'’()-]+$/u;

const optionalGstin = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => v === '' || gstinProblem(v) !== 'format', 'shop.v.gstin')
  .refine((v) => v === '' || gstinProblem(v) !== 'check', 'shop.v.gstinCheck');

const cityNameOk = (v) => typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= REG_LIMITS.cityName && CITY_CHARS.test(v.trim());

/**
 * Store application (no username/password: the admin allocates them after approval).
 * The map pin is checked by the screen; the backend re-validates everything.
 */
export const shopApplicationSchema = z
  .object({
    fullName: z.string().trim().min(2, 'validation.nameMin').max(REG_LIMITS.fullName, 'shop.v.applicantNameMax').regex(LETTERS, 'shop.v.applicantNameLetters'),
    phone: z.string().transform(sanitizePhoneInput).refine(isValidIndianMobile, 'validation.phoneInvalid'),
    email: z
      .string()
      .trim()
      .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), 'validation.emailInvalid'),
    storeName: z.string().trim().min(2, 'shop.v.regStoreName').max(REG_LIMITS.storeName, 'shop.v.regStoreName').regex(STORE_NAME_CHARS, 'shop.v.storeNameChars'),
    storeCategories: z
      .array(z.enum(SHOP_CATEGORIES), { message: 'shop.v.storeTypes' })
      .min(1, 'shop.v.storeTypes')
      .refine((list) => new Set(list).size === list.length, 'shop.v.storeTypes'),
    state: z.string().refine((v) => INDIAN_STATES.includes(v), 'shop.v.stateSelect'),
    city: z.string(),
    cityName: z.string(),
    area: z.string().trim().min(2, 'shop.v.area').max(REG_LIMITS.area, 'shop.v.area'),
    pincode: z
      .string()
      .trim()
      .regex(/^[1-9]\d{5}$/, 'shop.v.pincode'),
    addressLine1: z.string().trim().min(3, 'shop.v.addressLine1').max(REG_LIMITS.addressLine, 'shop.v.addressLine1'),
    addressLine2: z.string().trim().max(REG_LIMITS.addressLine, 'shop.v.addressLine2'),
    serviceRadiusMetres: z.number({ message: 'shop.v.serviceRadius' }).refine((n) => SERVICE_RANGES.includes(n), 'shop.v.serviceRadius'),
    gstin: optionalGstin,
    fssai: optionalText(/^\d{14}$/, 'shop.v.fssai'),
  })
  // `when` runs these even when other fields have errors, so every problem shows at once.
  .refine((v) => v.city === CITY_OTHER || citiesOf(v.state).includes(v.city), { path: ['city'], message: 'shop.v.citySelect', when: () => true })
  .refine((v) => v.city !== CITY_OTHER || cityNameOk(v.cityName), { path: ['cityName'], message: 'shop.v.cityName', when: () => true });

/** The city the seller chose or typed. */
export const applicationCity = (v) => (v.city === CITY_OTHER ? v.cityName.trim() : v.city);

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

/** Shop-written descriptions are short.
 * `max` is raised to the saved length for an older product written before the limit or one from Apna Mart's catalogue, so it still saves. */
export const DESCRIPTION_MAX = 30;
const shortDescription = (max = DESCRIPTION_MAX) => z.string().trim().max(max, 'shop.v.description');

const savedStock = wholeNumber('shop.v.currentStock', { max: 100000 });
export const productSchema = (creating, { descriptionMax = DESCRIPTION_MAX } = {}) =>
  z
    .object({
      name: z.string().trim().min(2, 'shop.v.productName').max(80, 'shop.v.productName'),
      brand: z.string().trim().max(40, 'shop.v.brand'),
      unitLabel: z.string().trim().min(1, 'shop.v.unit').max(30, 'shop.v.unit'),
      categoryId: z.string().min(1, 'shop.v.category'),
      price: money('shop.v.price'),
      mrp: optionalMoney('shop.v.mrp'),
      description: shortDescription(descriptionMax),
      subcategory: z.string().trim().max(40, 'shop.v.subcategory').optional().default(''),
      imageUrl: z.string().nullable().optional().default(null),
      stock: creating ? wholeNumber('shop.v.stock') : savedStock.optional(),
      lowStockThreshold: wholeNumber('shop.v.threshold', { max: 1000 }),
      isActive: z.boolean(),
    })
    .refine((v) => v.mrp == null || v.mrp >= v.price, { path: ['mrp'], message: 'shop.v.mrpBelowPrice' });

export const MAX_SIZES = 10;
const sizeSchema = z
  .object({
    id: z.string().optional(), // set = already saved
    unitLabel: z.string().trim().min(1, 'shop.v.size').max(30, 'shop.v.size'),
    price: money('shop.v.price'),
    mrp: optionalMoney('shop.v.mrp'),
    stock: z.string(),
    lowStockThreshold: wholeNumber('shop.v.threshold', { max: 1000 }),
    isActive: z.boolean(),
  })
  .refine((v) => v.mrp == null || v.mrp >= v.price, { path: ['mrp'], message: 'shop.v.mrpBelowPrice' })
  .refine((v) => v.id || wholeNumber('shop.v.stock').safeParse(v.stock).success, { path: ['stock'], message: 'shop.v.stock' })
  .refine((v) => !v.id || savedStock.safeParse(v.stock).success, { path: ['stock'], message: 'shop.v.currentStock' });

/** A product sold in several sizes: shared details once, the rest per size. */
export const productSizesSchemaFor = (descriptionMax = DESCRIPTION_MAX) => z.object({
  name: z.string().trim().min(2, 'shop.v.productName').max(80, 'shop.v.productName'),
  brand: z.string().trim().max(40, 'shop.v.brand'),
  categoryId: z.string().min(1, 'shop.v.category'),
  description: shortDescription(descriptionMax),
  subcategory: z.string().trim().max(40, 'shop.v.subcategory').optional().default(''),
  imageUrl: z.string().nullable().optional().default(null),
  sizes: z
    .array(sizeSchema)
    .min(2, 'shop.v.sizesMin')
    .max(MAX_SIZES, 'shop.v.sizesMax')
    .superRefine((sizes, ctx) => {
      const names = sizes.map((s) => s.unitLabel.toLowerCase());
      names.forEach((n, i) => names.indexOf(n) < i && ctx.addIssue({ code: 'custom', path: [i, 'unitLabel'], message: 'shop.v.sizeSame' }));
    }),
});

export const productSizesSchema = productSizesSchemaFor();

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
