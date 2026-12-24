// DEV-ONLY fake admin endpoints for products and photo uploads (docs/API_CONTRACT_DRAFT.md).
// The real ones are in supabase/functions/api/admin.js; both run the same contract suites.
import { fail, load, ok, save } from './mockAuth';
import { CATEGORY, INVENTORY, PRODUCT, STORE, familyOf, isCatalogue, stockStatus, syncCatalog } from './mockCatalog';
import { devImage } from './devImages';

const invalid = (fieldErrors) => fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
const contains = (q, ...fields) => !q || fields.some((f) => String(f || '').toLowerCase().includes(String(q).toLowerCase()));
const validImage = (url) => /^(data:image\/(jpeg|png|webp);base64,|https?:\/\/)/.test(String(url));

// ---- products ----
const live = () => Object.values(PRODUCT).filter((p) => !p.removed);
const sameAs = (p) => live().some((x) => familyOf(x.id) !== familyOf(p.id) && x.name.toLowerCase() === p.name.toLowerCase() && x.unitLabel.toLowerCase() === p.unitLabel.toLowerCase());

/** Every size of a product, in order (just the product itself when it has one size). */
const familyIds = (p) =>
  live()
    .filter((x) => familyOf(x.id) === familyOf(p.id))
    .sort((a, b) => (a.variantPosition || 0) - (b.variantPosition || 0))
    .map((x) => x.id);
/** A product sold in several sizes is listed once, as its first size. */
export const isFirstSize = (p) => !p.variantGroupId || familyIds(p)[0] === p.id;

/** The shop that added a product (or a size); null for Apna Mart's catalogue. */
const ownerOf = (id) => (PRODUCT[id].isCustom ? INVENTORY.find((i) => i.productId === id)?.storeId : null);

function productRow(db, p, storeId) {
  const ids = familyIds(p);
  const invs = INVENTORY.filter((i) => ids.includes(i.productId) && !i.deleted && (!storeId || i.storeId === storeId));
  const owner = ownerOf(p.id);
  const prices = invs.map((i) => i.price);
  const block = db.productBlocks[p.id];
  return {
    productId: p.id,
    name: p.name,
    brand: p.brand,
    unitLabel: p.unitLabel,
    imageUrl: p.imageUrl || devImage(familyOf(p.id)),
    mrp: p.mrp ?? null,
    categoryId: p.categoryId,
    categoryName: CATEGORY[p.categoryId]?.name ?? '—',
    isCustom: Boolean(p.isCustom),
    storeName: STORE[owner]?.name ?? null,
    sizesCount: new Set(invs.map((i) => i.productId)).size > 1 ? new Set(invs.map((i) => i.productId)).size : 0, // 0 = sold in one size
    storesCount: new Set(invs.map((i) => i.storeId)).size,
    minPrice: prices.length ? Math.min(...prices) : null,
    maxPrice: prices.length ? Math.max(...prices) : null,
    stock: invs.reduce((n, i) => n + i.availableQuantity, 0),
    possibleDuplicate: sameAs(p),
    blocked: Boolean(block),
    blockReason: block?.reason ?? null,
  };
}
const productDetail = (db, p) => {
  const ids = familyIds(p);
  const invs = INVENTORY.filter((i) => ids.includes(i.productId) && !i.deleted).sort((a, b) => ids.indexOf(a.productId) - ids.indexOf(b.productId));
  const stores = invs.filter((i, n) => invs.findIndex((x) => x.storeId === i.storeId) === n);
  return {
  ...productRow(db, p),
  description: p.description || '',
  subcategory: p.subcategory ?? null,
  createdAt: null,
  stores: stores.map((i) => {
    const own = invs.filter((x) => x.storeId === i.storeId);
    const stock = own.reduce((n, x) => n + x.availableQuantity, 0);
    return {
      storeId: i.storeId,
      storeName: STORE[i.storeId].name,
      storeIsLive: STORE[i.storeId].isActive !== false,
      price: Math.min(...own.map((x) => x.price)),
      mrp: i.mrp ?? p.mrp,
      stock,
      stockStatus: stockStatus(stock),
      isActive: own.some((x) => x.isActive),
      sizesCount: own.length > 1 ? own.length : 0,
    };
  }),
  sizes:
    ids.length > 1
      ? [...new Set(invs.map((i) => i.productId))].map((id) => {
          const sold = invs.filter((i) => i.productId === id);
          const stock = sold.reduce((n, x) => n + x.availableQuantity, 0);
          return { productId: id, unitLabel: PRODUCT[id].unitLabel, price: Math.min(...sold.map((x) => x.price)), mrp: sold[0].mrp ?? PRODUCT[id].mrp, stock, stockStatus: stockStatus(stock), isActive: sold.some((x) => x.isActive), storeName: PRODUCT[id].isCustom && isCatalogue(id) ? STORE[sold[0].storeId].name : null };
        })
      : [],
  };
};

async function handleProducts(db, user, method, path, body, query, paginate) {
  if (method === 'GET' && path === '/admin/products') {
    const list = live()
      .filter(isFirstSize)
      .map((p) => productRow(db, p, query.storeId))
      .filter((p) => (!query.storeId || p.storesCount) && (!query.categoryId || p.categoryId === query.categoryId))
      .filter((p) => !query.source || p.isCustom === (query.source === 'shop'))
      .filter((p) => ({ blocked: p.blocked, active: !p.blocked, duplicate: p.possibleDuplicate })[query.status] ?? true)
      .filter((p) => contains(query.q, p.name, p.brand, p.storeName))
      .sort((a, b) => Number(b.isCustom) - Number(a.isCustom) || a.name.localeCompare(b.name));
    return ok(paginate(list, query));
  }
  const m = /^\/admin\/products\/([^/]+)(?:\/(block|remove))?$/.exec(path);
  if (!m) return null;
  const p = PRODUCT[decodeURIComponent(m[1])];
  if (!p || p.removed) return fail(404, 'NOT_FOUND', 'Product not found.');
  if (method === 'GET' && !m[2]) return ok(productDetail(db, p));

  if (method === 'PATCH' && !m[2]) {
    const e = {};
    if ('name' in body && String(body.name).trim().length < 2) e.name = 'Enter the product name (2–80 characters).';
    if ('unitLabel' in body && !String(body.unitLabel).trim()) e.unitLabel = 'Enter the pack size, like 500 g.';
    if ('categoryId' in body && !CATEGORY[body.categoryId]) e.categoryId = 'Choose a category.';
    if ('mrp' in body && !(body.mrp > 0)) e.mrp = 'Enter a valid MRP.';
    if (body.imageUrl && !validImage(body.imageUrl)) e.imageUrl = 'Upload the photo first.';
    if (!e.unitLabel && 'unitLabel' in body && familyIds(p).some((id) => id !== p.id && (ownerOf(id) === ownerOf(p.id) || !ownerOf(id) || !ownerOf(p.id)) && PRODUCT[id].unitLabel.toLowerCase() === String(body.unitLabel).trim().toLowerCase())) e.unitLabel = 'Each size needs a different name.';
    if (Object.keys(e).length) return invalid(e);
    // A shop-added product is sold by one shop, so the correction replaces the MRP that shop typed.
    if (p.isCustom && 'mrp' in body) INVENTORY.filter((i) => i.productId === p.id).forEach((i) => db.productOverrides[i.id] && delete db.productOverrides[i.id].mrp);
    // Pack size and MRP belong to the size itself, the rest to every size.
    familyIds(p).forEach((id) => {
      const edit = (db.productEdits[id] = { ...(db.productEdits[id] || {}) });
      ['name', 'brand', 'categoryId', 'description', 'subcategory', 'imageUrl', ...(id === p.id ? ['unitLabel', 'mrp'] : [])].forEach((k) => k in body && (edit[k] = body[k]));
    });
  } else if (method === 'POST' && m[2]) {
    const reason = String(body.reason || '').trim();
    if ((m[2] === 'remove' || body.blocked) && reason.length < 3) return fail(400, 'VALIDATION_ERROR', 'Give a reason (3–300 characters).', { fieldErrors: { reason: 'Give a reason (3–300 characters).' } });
    // Hiding or removing a product covers all its sizes.
    familyIds(p).forEach((id) => {
      if (m[2] === 'remove') db.productEdits[id] = { ...(db.productEdits[id] || {}), removed: true, removedReason: reason };
      else if (body.blocked) db.productBlocks[id] = { reason, at: new Date().toISOString(), by: user.id };
      else delete db.productBlocks[id];
    });
  } else return null;
  syncCatalog(db);
  await save();
  return ok(m[2] === 'remove' ? { productId: p.id, removed: true } : productDetail(db, PRODUCT[p.id]));
}

export async function handleAdminCatalogue(user, method, path, { body, query }, paginate) {
  const db = await load();
  if (method === 'POST' && path === '/admin/uploads/image') {
    const problem = (status, code, msg) => fail(status, code, msg, { fieldErrors: { image: msg } });
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(body.contentType)) return problem(400, 'VALIDATION_ERROR', 'Use a JPG, PNG or WebP photo.');
    if (!/^[A-Za-z0-9+/=]+$/.test(String(body.base64 || ''))) return problem(400, 'VALIDATION_ERROR', 'The photo could not be read.');
    if (body.base64.length * 0.75 > 5 * 1024 * 1024) return problem(413, 'FILE_TOO_LARGE', 'This photo is larger than 5 MB. Choose a smaller one.');
    return ok({ imageUrl: `data:${body.contentType};base64,${body.base64}` }, 201);
  }
  return handleProducts(db, user, method, path, body, query, paginate);
}
