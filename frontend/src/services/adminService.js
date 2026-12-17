// /admin – docs/API_CONTRACT_DRAFT.md (F10). Admin role only; the backend enforces every rule.
import api from './apiClient';

const unwrap = (res) => (res && typeof res === 'object' && 'data' in res ? res.data : res);
const enc = encodeURIComponent;
const page = ({ page: p = 1, pageSize = 25, signal, ...query } = {}) => ({ query: { ...query, page: p, pageSize }, signal });

export const getDashboard = async ({ signal } = {}) => unwrap(await api.get('/admin/dashboard', { signal }));

export const getApplications = async (opts) => unwrap(await api.get('/admin/applications', page(opts)));
/** Store applications need `username` (admin-allocated); the response carries one-time `credentials`. */
export const approveApplication = async (id, { username } = {}) => unwrap(await api.post(`/admin/applications/${enc(id)}/approve`, username ? { username } : {}));
export const getApplication = async (id, { signal } = {}) => unwrap(await api.get(`/admin/applications/${enc(id)}`, { signal }));
export const startReview = async (id) => unwrap(await api.post(`/admin/applications/${enc(id)}/review`, {}));
export const requestMoreInfo = async (id, message) => unwrap(await api.post(`/admin/applications/${enc(id)}/request-info`, { message }));
export const checkUsername = async (username, { exceptUserId, signal } = {}) => unwrap(await api.get('/admin/usernames/available', { query: { username, exceptUserId }, signal }));
/** New temporary password for an approved shopkeeper (sent by SMS; returned once). */
export const resetAccess = async (userId) => unwrap(await api.post(`/admin/users/${enc(userId)}/reset-access`, {}));
export const rejectApplication = async (id, reason) => unwrap(await api.post(`/admin/applications/${enc(id)}/reject`, { reason }));

export const getStores = async (opts) => unwrap(await api.get('/admin/stores', page(opts)));
export const getStore = async (id, { signal } = {}) => unwrap(await api.get(`/admin/stores/${enc(id)}`, { signal }));
export const setStoreActive = async (id, active, reason) => unwrap(await api.post(`/admin/stores/${enc(id)}/status`, { active, reason: reason || undefined }));

export const getShopkeepers = async (opts) => unwrap(await api.get('/admin/shopkeepers', page(opts)));
export const getCustomers = async (opts) => unwrap(await api.get('/admin/customers', page(opts)));
export const getPartners = async (opts) => unwrap(await api.get('/admin/partners', page(opts)));
export const getUser = async (id, { signal } = {}) => unwrap(await api.get(`/admin/users/${enc(id)}`, { signal }));
/** Full order history of a customer, or the orders of a shopkeeper's store / a delivery partner. */
export const getUserOrders = async ({ userId, ...opts }) => unwrap(await api.get(`/admin/users/${enc(userId)}/orders`, page(opts)));
export const setSuspended = async (id, suspended, reason) => unwrap(await api.post(`/admin/users/${enc(id)}/suspend`, { suspended, reason: reason || undefined }));

// One order, opened from a customer, store or partner. (The live orders list was removed from the admin panel.)
export const getOrder = async (id, { signal } = {}) => unwrap(await api.get(`/admin/orders/${enc(id)}`, { signal }));
export const cancelOrder = async (id, reason) => unwrap(await api.post(`/admin/orders/${enc(id)}/cancel`, { reason }));

// ---- store service-range change requests ----
export const getRangeRequests = async (opts = {}) => unwrap(await api.get('/admin/range-requests', page(opts)));
export const approveRangeRequest = async (id) => unwrap(await api.post(`/admin/range-requests/${enc(id)}/approve`, {}));
export const rejectRangeRequest = async (id, reason) => unwrap(await api.post(`/admin/range-requests/${enc(id)}/reject`, { reason }));

export const getSettings = async ({ signal } = {}) => unwrap(await api.get('/admin/settings', { signal }));
export const updateSettings = async (patch) => unwrap(await api.patch('/admin/settings', patch));
export const getReports = async ({ from, to, signal } = {}) => unwrap(await api.get('/admin/reports', { query: { from, to }, signal }));

// ---- F10b: catalogue ----
export const getCategories = async ({ signal } = {}) => unwrap(await api.get('/admin/categories', { signal }));
export const createCategory = async (name) => unwrap(await api.post('/admin/categories', { name }));
export const updateCategory = async (id, patch) => unwrap(await api.patch(`/admin/categories/${enc(id)}`, patch));
export const moveCategory = async (id, direction) => unwrap(await api.post(`/admin/categories/${enc(id)}/move`, { direction }));
export const getProducts = async (opts) => unwrap(await api.get('/admin/products', page(opts)));
export const setProductBlocked = async (productId, blocked, reason) => unwrap(await api.post(`/admin/products/${enc(productId)}/block`, { blocked, reason: reason || undefined }));
export const getProduct = async (id, { signal } = {}) => unwrap(await api.get(`/admin/products/${enc(id)}`, { signal }));
export const updateProduct = async (id, patch) => unwrap(await api.patch(`/admin/products/${enc(id)}`, patch));
export const removeProduct = async (id, reason) => unwrap(await api.post(`/admin/products/${enc(id)}/remove`, { reason }));

// ---- home page banners ----
export const getBanners = async ({ signal } = {}) => unwrap(await api.get('/admin/banners', { signal }));
/** Creates a banner, or changes the given fields when `id` is set. */
export const saveBanner = async ({ id, ...values }) => unwrap(await (id ? api.patch(`/admin/banners/${enc(id)}`, values) : api.post('/admin/banners', values)));
export const deleteBanner = async (id) => unwrap(await api.delete(`/admin/banners/${enc(id)}`));
/** direction: up | down. Returns the whole list in its new order. */
export const moveBanner = async (id, direction) => unwrap(await api.post(`/admin/banners/${enc(id)}/move`, { direction }));

/** folder: banners | products. Returns { imageUrl }. */
export const uploadImage = async ({ base64, contentType, folder }) => unwrap(await api.post('/admin/uploads/image', { base64, contentType, folder }, { timeout: 60_000 }));
