// One phone OTP on a form (sign-up and log-in): sending, the resend countdown and wrong, expired
// or used-up codes. The server owns every limit; this only mirrors it. The code stays in memory.
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '../context/AuthContext';
import { OTP_LENGTH } from '../config/constants';
import { errorMessage } from '../utils/errorMessage';
import useCountdown from './useCountdown';

/**
 * `purpose`: 'register' | 'phone_login', or any other with its own `request(phone)` (→ OTP object).
 */
export default function usePhoneOtp(purpose, request) {
  const { t } = useTranslation();
  const { requestPhoneOtp } = useAuth();
  const [sent, setSent] = useState(null); // { verificationId, phoneMasked, phone }
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false); // expired or out of attempts → a new code is needed
  const [sending, setSending] = useState(false);
  const { remaining, start } = useCountdown(0);

  const reset = useCallback(() => {
    setSent(null);
    setCode('');
    setError('');
    setLocked(false);
    start(0);
  }, [start]);

  /** Sends (or re-sends) a code. Throws errors that belong to the form, e.g. PHONE_EXISTS. */
  const send = async (phone) => {
    if (sending) return;
    setSending(true);
    setError('');
    try {
      const otp = await (request ? request(phone) : requestPhoneOtp(phone, purpose));
      setSent({ verificationId: otp.verificationId, phoneMasked: otp.phoneMasked, phone });
      setCode('');
      setLocked(false);
      start(otp.resendAfter ?? 30);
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
    setError(messages[e.code]);
    return true;
  };

  return { sent, code, setCode, error, setError, locked, sending, wait: remaining, send, reset, reject, complete: Boolean(sent) && !locked && code.length === OTP_LENGTH };
}
