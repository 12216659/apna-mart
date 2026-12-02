// /users – endpoint paths pending confirmation against docs/API_CONTRACT.md.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;

export async function getMe({ signal } = {}) {
  return unwrap(await api.get('/users/me', { signal }));
}
