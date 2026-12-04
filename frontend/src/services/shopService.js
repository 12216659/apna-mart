// /shopkeeper – docs/API_CONTRACT_DRAFT.md (F7). The backend scopes everything to the
// signed-in shopkeeper's own store; the app never sends a store id.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;
const enc = encodeURIComponent;

/** Shopkeeper sign-up + store application. Returns the OTP object (purpose signup). */
export const registerShop = async ({ fullName, username, phone, password, store }) =>
  unwrap(await api.post('/shopkeeper/register', { fullName, username, phone, password, store }, { auth: false }));

export const getDashboard = async ({ signal } = {}) => unwrap(await api.get('/shopkeeper/dashboard', { signal }));

export const getStore = async ({ signal } = {}) => unwrap(await api.get('/shopkeeper/store', { signal }));
export const updateStore = async (patch) => unwrap(await api.patch('/shopkeeper/store', patch));

export const getProducts = async ({ q, categoryId, status, lowStock, page = 1, pageSize = 20, signal } = {}) =>
  unwrap(await api.get('/shopkeeper/products', { query: { q: q || undefined, categoryId, status, lowStock: lowStock ? 'true' : undefined, page, pageSize }, signal }));
export const getProduct = async (id, { signal } = {}) => unwrap(await api.get(`/shopkeeper/products/${enc(id)}`, { signal }));
export const createProduct = async (fields) => unwrap(await api.post('/shopkeeper/products', fields));
export const updateProduct = async (id, patch) => unwrap(await api.patch(`/shopkeeper/products/${enc(id)}`, patch));
export const adjustStock = async (id, { change, reason, note }) => unwrap(await api.post(`/shopkeeper/products/${enc(id)}/stock`, { change, reason, note: note || undefined }));
export const getStockHistory = async (id, { page = 1, pageSize = 30, signal } = {}) =>
  unwrap(await api.get(`/shopkeeper/products/${enc(id)}/stock-history`, { query: { page, pageSize }, signal }));

export const getOrders = async ({ status, page = 1, pageSize = 20, signal } = {}) =>
  unwrap(await api.get('/shopkeeper/orders', { query: { status, page, pageSize }, signal }));
export const getOrder = async (id, { signal } = {}) => unwrap(await api.get(`/shopkeeper/orders/${enc(id)}`, { signal }));
export const orderAction = async (id, action, reason) => unwrap(await api.post(`/shopkeeper/orders/${enc(id)}/actions`, { action, reason: reason || undefined }));

/** Store pickup: send the OTP the customer read out; the backend verifies it (the shop never sees the code). */
export const verifyPickupOtp = async (id, otp) => unwrap(await api.post(`/shopkeeper/orders/${enc(id)}/pickup-otp/verify`, { otp }));

export const getEarnings = async ({ from, to, signal } = {}) => unwrap(await api.get('/shopkeeper/earnings', { query: { from, to }, signal }));
