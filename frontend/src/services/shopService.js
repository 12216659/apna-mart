// /shopkeeper – docs/API_CONTRACT_DRAFT.md (F7). The backend scopes everything to the
// signed-in shopkeeper's own store; the app never sends a store id.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;
const enc = encodeURIComponent;

// ---- Store applications (no credentials: the admin allocates the username after approval) ----
const noAuth = { auth: false };

/** Service ranges a new store may choose, capped by the admin's maximum. */
export const getServiceRangeOptions = async ({ signal } = {}) => unwrap(await api.get('/shopkeeper/service-range-options', { auth: false, signal }));

/** Submits a store application. Returns the OTP object (purpose 'application') + applicationReference. */
export const submitApplication = async ({ fullName, phone, email, store, business }) =>
  unwrap(await api.post('/shopkeeper/applications', { fullName, phone, email: email || undefined, store, business }, noAuth));

/** Starts an OTP to the applicant's number so they can read their application status. */
export const lookupApplicationStatus = async (phone) => unwrap(await api.post('/shopkeeper/applications/status-lookup', { phone }, noAuth));

/** Re-reads the status with the short-lived token returned by the OTP step (sent in the body, never the URL). */
export const getApplicationStatus = async (statusToken) => unwrap(await api.post('/shopkeeper/applications/status', { statusToken }, noAuth));
export const respondToInfoRequest = async (statusToken, message) => unwrap(await api.post('/shopkeeper/applications/respond', { statusToken, message }, noAuth));

export const getDashboard = async ({ signal } = {}) => unwrap(await api.get('/shopkeeper/dashboard', { signal }));

export const getStore = async ({ signal } = {}) => unwrap(await api.get('/shopkeeper/store', { signal }));
export const updateStore = async (patch) => unwrap(await api.patch('/shopkeeper/store', patch));
/** Ask Apna Mart to change the store's service range (admin approves). */
export const requestServiceRange = async ({ serviceRadiusMetres, reason }) => unwrap(await api.post('/shopkeeper/store/service-range', { serviceRadiusMetres, reason: reason || undefined }));
export const cancelServiceRangeRequest = async () => unwrap(await api.delete('/shopkeeper/store/service-range'));

/** `stock`: in | low | out. `status`: active | inactive. */
export const getProducts = async ({ q, categoryId, status, stock, lowStock, page = 1, pageSize = 20, signal } = {}) =>
  unwrap(await api.get('/shopkeeper/products', { query: { q: q || undefined, categoryId, status, stock, lowStock: lowStock ? 'true' : undefined, page, pageSize }, signal }));
export const getProduct = async (id, { signal } = {}) => unwrap(await api.get(`/shopkeeper/products/${enc(id)}`, { signal }));
export const createProduct = async (fields) => unwrap(await api.post('/shopkeeper/products', fields));
export const updateProduct = async (id, patch) => unwrap(await api.patch(`/shopkeeper/products/${enc(id)}`, patch));
export const deleteProduct = async (id) => unwrap(await api.delete(`/shopkeeper/products/${enc(id)}`));
/** Uploads a product photo; returns { imageUrl } to put on the product. */
export const uploadProductImage = async ({ base64, contentType }) => unwrap(await api.post('/shopkeeper/uploads/product-image', { base64, contentType }));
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
