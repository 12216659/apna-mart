// Maps a normalised ApiError to a translated, user-facing message.
// Connectivity problems always use our translated text; otherwise a specific backend message
// (e.g. "Username already taken") wins over the generic text for its status.
import { ERROR_CODES } from '../config/errorCodes';

const KEY_BY_CODE = {
  [ERROR_CODES.NETWORK]: 'errors.network',
  [ERROR_CODES.TIMEOUT]: 'errors.timeout',
  [ERROR_CODES.NOT_CONFIGURED]: 'errors.notConfigured',
  [ERROR_CODES.UNAUTHORIZED]: 'errors.unauthorized',
  [ERROR_CODES.FORBIDDEN]: 'errors.forbidden',
  [ERROR_CODES.NOT_FOUND]: 'errors.notFound',
  [ERROR_CODES.SERVER]: 'errors.server',
};

const CLIENT_SIDE = new Set([ERROR_CODES.NETWORK, ERROR_CODES.TIMEOUT, ERROR_CODES.NOT_CONFIGURED]);

export function errorMessage(error, t) {
  if (!error) return '';
  const key = KEY_BY_CODE[error.code] || 'errors.generic';
  if (CLIENT_SIDE.has(error.code)) return t(key);
  const hasBackendMessage = error.name === 'ApiError' && error.message && error.message !== error.code;
  return hasBackendMessage ? error.message : t(key);
}
