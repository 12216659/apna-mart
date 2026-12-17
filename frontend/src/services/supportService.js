// /support – contact details, and the signed-in person's own requests to Apna Mart.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;

export const getSupport = async ({ signal } = {}) => unwrap(await api.get('/support', { signal }));
export const getRequests = async ({ signal } = {}) => unwrap(await api.get('/support/requests', { signal }));
export const sendRequest = async ({ topic, message, orderId }) => unwrap(await api.post('/support/requests', { topic, message, orderId: orderId || undefined }));
