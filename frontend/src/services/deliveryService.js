// /delivery – docs/API_CONTRACT_DRAFT.md (F8). The backend scopes everything to the signed-in
// partner. The customer's delivery code is never returned here; the partner types what the
// customer reads out.
import api from './apiClient';

// `data` may legitimately be null (no current delivery), so don't fall back to the envelope.
const unwrap = (res) => (res && typeof res === 'object' && 'data' in res ? res.data : res);
const enc = encodeURIComponent;

export const registerPartner = async ({ fullName, username, phone, password, vehicle }) =>
  unwrap(await api.post('/delivery/register', { fullName, username, phone, password, vehicle }, { auth: false }));

export const getMe = async ({ signal } = {}) => unwrap(await api.get('/delivery/me', { signal }));
export const setOnline = async (online) => unwrap(await api.patch('/delivery/status', { online }));
export const sendLocation = async ({ latitude, longitude, accuracy }) => unwrap(await api.post('/delivery/location', { latitude, longitude, accuracy }));

export const getDashboard = async ({ signal } = {}) => unwrap(await api.get('/delivery/dashboard', { signal }));
export const getOffers = async ({ signal } = {}) => unwrap(await api.get('/delivery/offers', { signal }));
export const acceptOffer = async (orderId) => unwrap(await api.post(`/delivery/offers/${enc(orderId)}/accept`, {}));
export const declineOffer = async (orderId) => unwrap(await api.post(`/delivery/offers/${enc(orderId)}/decline`, {}));

export const getCurrent = async ({ signal } = {}) => unwrap(await api.get('/delivery/assignments/current', { signal }));
export const getAssignment = async (orderId, { signal } = {}) => unwrap(await api.get(`/delivery/assignments/${enc(orderId)}`, { signal }));
export const confirmPickup = async (orderId) => unwrap(await api.post(`/delivery/assignments/${enc(orderId)}/pickup`, {}));
export const releaseAssignment = async (orderId, reason) => unwrap(await api.post(`/delivery/assignments/${enc(orderId)}/release`, { reason }));
export const deliver = async (orderId, otp) => unwrap(await api.post(`/delivery/assignments/${enc(orderId)}/deliver`, { otp }));

export const getHistory = async ({ page = 1, pageSize = 20, signal } = {}) => unwrap(await api.get('/delivery/history', { query: { page, pageSize }, signal }));
