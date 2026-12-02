import api, { ApiError, normaliseErrorBody, setSessionExpiredHandler } from '../services/apiClient';
import * as storage from '../services/storageService';
import { ERROR_CODES } from '../config/errorCodes';

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  };
}

describe('apiClient', () => {
  beforeEach(async () => {
    global.fetch = jest.fn();
    await storage.clearTokens();
    setSessionExpiredHandler(null);
  });

  it('prefixes the base URL, sends JSON and the bearer token', async () => {
    await storage.setTokens({ accessToken: 'A1', refreshToken: 'R1' });
    fetch.mockResolvedValueOnce(response(200, { data: { ok: true } }));

    const res = await api.post('/cart/items', { productId: 'p1' }, { idempotencyKey: 'key-1' });

    expect(res).toEqual({ data: { ok: true } });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://api.test.example/api/v1/cart/items');
    expect(init.headers.Authorization).toBe('Bearer A1');
    expect(init.headers['Idempotency-Key']).toBe('key-1');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ productId: 'p1' });
  });

  it('drops empty query params', async () => {
    fetch.mockResolvedValueOnce(response(200, {}));
    await api.get('/stores/nearby', { query: { lat: 17.4, lng: 78.5, category: '', open: undefined } });
    expect(fetch.mock.calls[0][0]).toBe('https://api.test.example/api/v1/stores/nearby?lat=17.4&lng=78.5');
  });

  it('refreshes once on 401 and retries the original request', async () => {
    await storage.setTokens({ accessToken: 'old', refreshToken: 'R1' });
    fetch
      .mockResolvedValueOnce(response(401, { error: { code: 'TOKEN_EXPIRED' } }))
      .mockResolvedValueOnce(response(200, { accessToken: 'new', refreshToken: 'R2' }))
      .mockResolvedValueOnce(response(200, { data: 'me' }));

    const res = await api.get('/users/me');

    expect(res).toEqual({ data: 'me' });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch.mock.calls[1][0]).toContain('/auth/refresh');
    expect(fetch.mock.calls[2][1].headers.Authorization).toBe('Bearer new');
    expect(await storage.getTokens()).toEqual({ accessToken: 'new', refreshToken: 'R2' });
  });

  it('shares one refresh between concurrent 401s', async () => {
    await storage.setTokens({ accessToken: 'old', refreshToken: 'R1' });
    let refreshCalls = 0;
    fetch.mockImplementation(async (url, init) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return response(200, { accessToken: 'new' });
      }
      return init.headers.Authorization === 'Bearer new' ? response(200, { ok: 1 }) : response(401, {});
    });

    await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(refreshCalls).toBe(1);
  });

  it('forces logout when refresh fails', async () => {
    await storage.setTokens({ accessToken: 'old', refreshToken: 'R1' });
    const onExpired = jest.fn();
    setSessionExpiredHandler(onExpired);
    fetch.mockResolvedValueOnce(response(401, {})).mockResolvedValueOnce(response(401, {}));

    await expect(api.get('/users/me')).rejects.toMatchObject({ code: ERROR_CODES.UNAUTHORIZED, status: 401 });
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(await storage.getTokens()).toEqual({ accessToken: null, refreshToken: null });
  });

  it('does not try to refresh for unauthenticated calls', async () => {
    fetch.mockResolvedValueOnce(response(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Wrong password' } }));
    await expect(api.post('/auth/login', {}, { auth: false })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', message: 'Wrong password' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('maps network failures to NETWORK_ERROR', async () => {
    fetch.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(api.get('/x')).rejects.toMatchObject({ code: ERROR_CODES.NETWORK });
  });
});

describe('normaliseErrorBody', () => {
  it('reads nested error objects with field errors', () => {
    const e = normaliseErrorBody(409, { error: { code: 'USERNAME_TAKEN', message: 'Username already taken.', fieldErrors: { username: 'taken' } } });
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ code: 'USERNAME_TAKEN', status: 409, fieldErrors: { username: 'taken' } });
  });

  it('reads errors arrays', () => {
    const e = normaliseErrorBody(422, { message: 'Invalid', errors: [{ field: 'phone', message: 'Already registered' }] });
    expect(e).toMatchObject({ code: ERROR_CODES.VALIDATION, fieldErrors: { phone: 'Already registered' } });
  });

  it('falls back to a status-based code for empty bodies', () => {
    expect(normaliseErrorBody(503, null).code).toBe(ERROR_CODES.SERVER);
    expect(normaliseErrorBody(404, null).code).toBe(ERROR_CODES.NOT_FOUND);
  });
});
