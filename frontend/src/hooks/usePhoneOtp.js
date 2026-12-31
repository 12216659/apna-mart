// One phone OTP on a form (sign-up and log-in): sending, the resend countdown and wrong, expired
// or used-up codes. The server owns every limit; this only mirrors it. The code stays in memory.
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '../context/AuthContext';
import { OTP_LENGTH } from '../config/constants';
import { getSentCode, rememberSentCode } from '../services/storageService';
import { errorMessage } from '../utils/errorMessage';
import useCountdown from './useCountdown';

/** Is a sent code still waiting for its form after a page load? (website) */
export const isCodeWaiting = (purpose) => Boolean(getSentCode(purpose));

/**
 * `purpose`: 'register' | 'phone_login', or any other with its own `request(phone)` (→ OTP object).
 * `remember`: on the website, a page load keeps the sent code's form (not the code).
 */
export default function usePhoneOtp(purpose, request, { remember = false } = {}) {
  const { t } = useTranslation();
  const { requestPhoneOtp } = useAuth();
  const [sent, setSent] = useState(() => (remember ? getSentCode(purpose) : null)); // { verificationId, phoneMasked, channel, phone, resendAt }
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false); // expired or out of attempts → a new code is needed
  const [sending, setSending] = useState(false);
  const [waitLeft] = useState(() => (sent ? Math.max(0, Math.ceil((sent.resendAt - Date.now()) / 1000)) : 0));
  const { remaining, start } = useCountdown(waitLeft);

  /** The code is used up: a page load must not bring its form back. */
  const forget = useCallback(() => {
    if (remember) rememberSentCode(purpose, null);
  }, [purpose, remember]);

  const reset = useCallback(() => {
    forget();
    setSent(null);
    setCode('');
    setError('');
    setLocked(false);
    start(0);
  }, [start, forget]);

  /** Sends (or re-sends) a code. Throws errors that belong to the form, e.g. PHONE_EXISTS. */
  const send = async (phone) => {
    if (sending) return;
    setSending(true);
    setError('');
    try {
      const otp = await (request ? request(phone) : requestPhoneOtp(phone, purpose));
      const wait = otp.resendAfter ?? 30;
      const next = { verificationId: otp.verificationId, phoneMasked: otp.phoneMasked, channel: otp.channel ?? null, phone, resendAt: Date.now() + wait * 1000 };
      setSent(next);
      if (remember) rememberSentCode(purpose, next);
      setCode('');
      setLocked(false);
      start(wait);
    } catch (e) {
      const wait = e?.code === 'OTP_RESEND_TOO_SOON' ? e.details?.retryAfter : null;
      if (!wait) throw e;
      start(wait);
      setError(t('otp.waitBeforeResend', { seconds: wait }));
    } finally {
      setSending(false);
    }
  };

  /** Shows a failed check next to the code. Returns false when the error isn't about the code. */
  const reject = (e) => {
    const left = e?.details?.attemptsLeft;
    const messages = {
      OTP_INVALID: left != null ? t('otp.invalid', { count: left }) : errorMessage(e, t),
      OTP_EXPIRED: t('otp.expired'),
      OTP_ATTEMPTS_EXCEEDED: t('otp.tooMany'),
      VERIFICATION_EXPIRED: t('otp.expired'),
    };
    if (!messages[e?.code]) return false;
    setCode('');
    setLocked(e.code !== 'OTP_INVALID');
    if (e.code !== 'OTP_INVALID') forget();
    setError(messages[e.code]);
    return true;
  };

  return { sent, code, setCode, error, setError, locked, sending, wait: remaining, send, reset, forget, reject, complete: Boolean(sent) && !locked && code.length === OTP_LENGTH };
}
