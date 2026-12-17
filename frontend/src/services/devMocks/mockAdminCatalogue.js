// DEV-ONLY fake admin endpoints for banners, products and photo uploads (docs/API_CONTRACT_DRAFT.md).
// The real ones are in supabase/functions/api/admin.js; both run the same contract suites.
import { fail, load, ok, save } from './mockAuth';
import { CATEGORY, INVENTORY, PRODUCT, STORE, homeBanners, stockStatus, syncCatalog } from './mockCatalog';
import { devImage } from './devImages';

const invalid = (fieldErrors) => fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
const contains = (q, ...fields) => !q || fields.some((f) => String(f || '').toLowerCase().includes(String(q).toLowerCase()));
const validImage = (url) => /^(data:image\/(jpeg|png|webp);base64,|https?:\/\/)/.test(String(url));

// ---- banners ----
const state = (b) => {
  const now = Date.now();
  if (b.isActive === false) return 'inactive';
  if (b.endsAt && Date.parse(b.endsAt) <= now) return 'ended';
  return b.startsAt && Date.parse(b.startsAt) > now ? 'scheduled' : 'live';
};
const bannerRow = (b, i) => ({
  id: b.id,
  title: b.title,
  description: b.subtitle || '',
  promoLabel: b.promoLabel || null,
  imageUrl: b.imageUrl || devImage(b.id),
  tone: b.tone,
  target: { type: b.target?.type || 'none', id: b.target?.id ?? null, name: CATEGORY[b.target?.id]?.name ?? STORE[b.target?.id]?.name ?? null },
  isActive: b.isActive !== false,
  state: state(b),
  startsAt: b.startsAt ?? null,
  endsAt: b.endsAt ?? null,
  sortOrder: i,
});

async function handleBanners(db, method, path, body) {
  const list = homeBanners(db);
  const all = () => list.map(bannerRow);
  if (method === 'GET' && path === '/admin/banners') return ok(all());
  const m = /^\/admin\/banners(?:\/([^/]+))?(\/move)?$/.exec(path);
  if (!m) return null;
  const i = list.findIndex((b) => b.id === m[1]);
  if (m[1] && i < 0) return fail(404, 'NOT_FOUND', 'Banner not found.');

  if (method === 'DELETE') {
    list.splice(i, 1);
    await save();
    return ok({ id: m[1], deleted: true });
  }
  if (method === 'POST' && m[2]) {
    const j = body.direction === 'up' ? i - 1 : i + 1;
    if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
    await save();
    return ok(all());
  }
  if (!(method === 'POST' && !m[1]) && method !== 'PATCH') return null;
  const b = m[1] ? { ...list[i] } : { id: `bn_${Date.now().toString(36)}${list.length}`, subtitle: '', tone: 'green', target: null, isActive: true };
  const e = {};
  if (!m[1] || 'title' in body) b.title = String(body.title || '').trim();
  if (b.title.length < 2 || b.title.length > 60) e.title = 'Title must be 2–60 characters.';
  if ('description' in body) b.subtitle = String(body.description || '').trim();
  if ('promoLabel' in body) b.promoLabel = String(body.promoLabel || '').trim() || null;
  if ('imageUrl' in body) b.imageUrl = body.imageUrl || null;
  if (b.imageUrl && !validImage(b.imageUrl)) e.image = 'Upload the photo first.';
  if ('tone' in body) b.tone = body.tone;
  if ('target' in body) b.target = body.target?.type && body.target.type !== 'none' ? { type: body.target.type, id: body.target.id } : null;
  if (b.target && !(b.target.type === 'store' ? STORE : CATEGORY)[b.target.id]) e.target = 'Choose what the banner opens.';
  ['startsAt', 'endsAt'].forEach((k) => k in body && (b[k] = body[k] || null));
  if (b.startsAt && b.endsAt && Date.parse(b.endsAt) <= Date.parse(b.startsAt)) e.endsAt = 'The end must be after the start.';
  if ('isActive' in body) b.isActive = Boolean(body.isActive);
  if (Object.keys(e).length) return invalid(e);
  if (m[1]) list[i] = b;
  else list.push(b);
  await save();
  return ok(bannerRow(b, list.indexOf(b)), m[1] ? 200 : 201);
}

// ---- products ----
const live = () => Object.values(PRODUCT).filter((p) => !p.removed);
const sameAs = (p) => live().some((x) => x.id !== p.id && x.name.toLowerCase() === p.name.toLowerCase() && x.unitLabel.toLowerCase() === p.unitLabel.toLowerCase());

function productRow(db, p, storeId) {
  const invs = INVENTORY.filter((i) => i.productId === p.id && !i.deleted && (!storeId || i.storeId === storeId));
  const owner = p.isCustom ? INVENTORY.find((i) => i.productId === p.id)?.storeId : null;
  const prices = invs.map((i) => i.price);
  const block = db.productBlocks[p.id];
  return {
    productId: p.id,
    name: p.name,
    brand: p.brand,
    unitLabel: p.unitLabel,
    imageUrl: p.imageUrl || devImage(p.id),
    mrp: p.mrp ?? null,
    categoryId: p.categoryId,
    categoryName: CATEGORY[p.categoryId]?.name ?? '—',
    isCustom: Boolean(p.isCustom),
    storeName: STORE[owner]?.name ?? null,
    storesCount: invs.length,
    minPrice: prices.length ? Math.min(...prices) : null,
    maxPrice: prices.length ? Math.max(...prices) : null,
    stock: invs.reduce((n, i) => n + i.availableQuantity, 0),
    possibleDuplicate: sameAs(p),
    blocked: Boolean(block),
    blockReason: block?.reason ?? null,
  };
}
const productDetail = (db, p) => ({
  ...productRow(db, p),
  description: p.description || '',
  subcategory: p.subcategory ?? null,
  createdAt: null,
  stores: INVENTORY.filter((i) => i.productId === p.id && !i.deleted).map((i) => ({
    storeId: i.storeId,
    storeName: STORE[i.storeId].name,
    storeIsLive: STORE[i.storeId].isActive !== false,
    price: i.price,
    mrp: i.mrp ?? p.mrp,
    stock: i.availableQuantity,
    stockStatus: stockStatus(i.availableQuantity),
    isActive: i.isActive,
  })),
});

async function handleProducts(db, user, method, path, body, query, paginate) {
  if (method === 'GET' && path === '/admin/products') {
    const list = live()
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
    if (Object.keys(e).length) return invalid(e);
    const edit = (db.productEdits[p.id] = { ...(db.productEdits[p.id] || {}) });
    ['name', 'brand', 'unitLabel', 'categoryId', 'description', 'subcategory', 'imageUrl', 'mrp'].forEach((k) => k in body && (edit[k] = body[k]));
  } else if (method === 'POST' && m[2]) {
    const reason = String(body.reason || '').trim();
    if ((m[2] === 'remove' || body.blocked) && reason.length < 3) return fail(400, 'VALIDATION_ERROR', 'Give a reason (3–300 characters).', { fieldErrors: { reason: 'Give a reason (3–300 characters).' } });
    if (m[2] === 'remove') db.productEdits[p.id] = { ...(db.productEdits[p.id] || {}), removed: true, removedReason: reason };
    else if (body.blocked) db.productBlocks[p.id] = { reason, at: new Date().toISOString(), by: user.id };
    else delete db.productBlocks[p.id];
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
    if (body.base64.length * 0.75 > 1024 * 1024) return problem(413, 'FILE_TOO_LARGE', 'This photo is larger than 1 MB. Choose a smaller one.');
    return ok({ imageUrl: `data:${body.contentType};base64,${body.base64}` }, 201);
  }
  return (await handleBanners(db, method, path, body)) || handleProducts(db, user, method, path, body, query, paginate);
}
