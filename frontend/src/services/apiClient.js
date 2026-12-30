// The single HTTP client. Every service calls `api.get/post/...`; screens never import this file.
//  - base URL from config/env
//  - attaches the access token
//  - on 401: refreshes ONCE (single-flight, shared by concurrent requests), retries, else forces logout
//  - supports Idempotency-Key (place order etc.)
//  - converts every failure into ApiError { code, message, fieldErrors, status }
import env from '../config/env';
import { API_PATHS, REQUEST_TIMEOUT_MS } from '../config/constants';
import { ERROR_CODES } from '../config/errorCodes';
import * as storage from './storageService';
import { createWaker } from './serverWake';

export { ERROR_CODES };

// Dev-only fake backend. `__DEV__ &&` lets the bundler drop the require from release builds.
const MOCK_BASE_URL = 'https://dev-mock.apnamart.invalid/api/v1';
const mockFetch = __DEV__ && env.useDevMocks ? require('./devMocks').default : null;
const baseUrl = () => (mockFetch ? MOCK_BASE_URL : env.apiUrl);
const transport = (url, init) => (mockFetch ? mockFetch(url, init) : fetch(url, init));

const PING_TIMEOUT_MS = 30_000;
const waker = env.isRelease
  ? createWaker({
      isOffline: () => globalThis.navigator?.onLine === false,
      ping: async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
        try {
          return (await fetch(`${env.apiUrl}/`, { method: 'GET', signal: controller.signal })).status;
        } finally {
          clearTimeout(timer);
        }
      },
    })
  : null;

/** Called when the app opens, so the server is usually awake before anyone needs it. */
export const wakeServer = () => waker?.ready();

const STATUS_CODES = {
  400: ERROR_CODES.VALIDATION,
  401: ERROR_CODES.UNAUTHORIZED,
  403: ERROR_CODES.FORBIDDEN,
  404: ERROR_CODES.NOT_FOUND,
  409: ERROR_CODES.CONFLICT,
  422: ERROR_CODES.VALIDATION,
  429: ERROR_CODES.RATE_LIMITED,
};

export class ApiError extends Error {
  constructor({ code, message, fieldErrors = {}, status = 0, details }) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.status = status;
    this.details = details;
  }
}

// Accepts the common backend shapes until docs/API_CONTRACT.md fixes one:
//   { error: { code, message, fieldErrors } } | { code, message, errors: [{ field, message }] }
export function normaliseErrorBody(status, body) {
  const src = body?.error && typeof body.error === 'object' ? body.error : body || {};
  let fieldErrors = src.fieldErrors || {};
  if (Array.isArray(src.errors)) {
    fieldErrors = src.errors.reduce((acc, e) => (e?.field ? { ...acc, [e.field]: e.message } : acc), fieldErrors);
  }
  const fallbackCode = STATUS_CODES[status] || (status >= 500 ? ERROR_CODES.SERVER : ERROR_CODES.UNKNOWN);
  return new ApiError({
    code: typeof src.code === 'string' ? src.code : fallbackCode,
    message: typeof src.message === 'string' ? src.message : undefined,
    fieldErrors,
    status,
    details: src.details,
  });
}

let onSessionExpired = () => {};
/** AuthContext registers its logout here so the client can force logout without importing UI code. */
export function setSessionExpiredHandler(fn) {
  onSessionExpired = typeof fn === 'function' ? fn : () => {};
}

let requestLanguage = 'en';
/** LanguageContext sets this so the backend can localise its messages. */
export function setRequestLanguage(lang) {
  requestLanguage = lang || 'en';
}

let refreshPromise = null;

async function refreshTokens() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const { refreshToken } = await storage.getTokens();
      if (!refreshToken) return false;
      try {
        const data = await rawRequest('POST', API_PATHS.REFRESH, { body: { refreshToken }, auth: false });
        const tokens = data?.data ?? data;
        if (!tokens?.accessToken) return false;
        await storage.setTokens(tokens);
        return true;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

function buildUrl(path, query) {
  const url = `${baseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? `${url}?${qs}` : url;
}

async function rawRequest(method, path, { body, query, headers = {}, auth = true, idempotencyKey, timeout = REQUEST_TIMEOUT_MS, signal } = {}) {
  if (!baseUrl()) throw new ApiError({ code: ERROR_CODES.NOT_CONFIGURED });

  const finalHeaders = { Accept: 'application/json', 'Accept-Language': requestLanguage, ...headers };
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) finalHeaders['Content-Type'] = 'application/json';
  if (idempotencyKey) finalHeaders['Idempotency-Key'] = idempotencyKey;
  if (auth) {
    const { accessToken } = await storage.getTokens();
    if (accessToken) finalHeaders.Authorization = `Bearer ${accessToken}`;
  }

  if (waker) await waker.ready();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), timeout);
  if (signal?.aborted) controller.abort('caller');
  const abortFromCaller = () => controller.abort('caller');
  signal?.addEventListener?.('abort', abortFromCaller);

  let response;
  try {
    response = await transport(buildUrl(path, query), {
      method,
      headers: finalHeaders,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    if (controller.signal.aborted && controller.signal.reason === 'timeout') {
      throw new ApiError({ code: ERROR_CODES.TIMEOUT });
    }
    if (signal?.aborted) throw e; // caller cancelled – let callers ignore AbortError
    throw new ApiError({ code: ERROR_CODES.NETWORK });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', abortFromCaller);
  }

  if (response.status < 500) waker?.answered();
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) throw normaliseErrorBody(response.status, data);
  return data;
}

async function request(method, path, options = {}) {
  try {
    return await rawRequest(method, path, options);
  } catch (e) {
    const canRefresh = options.auth !== false && e instanceof ApiError && e.status === 401;
    if (!canRefresh) throw e;
    const refreshed = await refreshTokens();
    if (!refreshed) {
      await storage.clearTokens();
      onSessionExpired();
      throw e;
    }
    try {
      return await rawRequest(method, path, options);
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) {
        await storage.clearTokens();
        onSessionExpired();
      }
      throw retryError;
    }
  }
}

const api = {
  get: (path, opts) => request('GET', path, opts),
  post: (path, body, opts) => request('POST', path, { ...opts, body }),
  put: (path, body, opts) => request('PUT', path, { ...opts, body }),
  patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
  delete: (path, opts) => request('DELETE', path, opts),
};

export default api;
