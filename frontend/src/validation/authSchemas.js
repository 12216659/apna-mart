// Client-side pre-checks mirroring docs/API_CONTRACT_DRAFT.md. Messages are i18n keys,
// translated by FormField. The backend remains the authority.
import { z } from 'zod';

import { isValidIndianMobile, sanitizePhoneInput } from '../utils/phone';

const password = z
  .string()
  .min(8, 'validation.passwordMin')
  .max(64, 'validation.passwordMax')
  .regex(/[A-Za-z]/, 'validation.passwordLetter')
  .regex(/\d/, 'validation.passwordDigit');

const phone = z
  .string()
  .transform(sanitizePhoneInput)
  .refine(isValidIndianMobile, 'validation.phoneInvalid');

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'validation.identifierRequired'),
  password: z.string().min(1, 'validation.passwordRequired'),
});

// Shared by customer signup (phone OTP, no password) and shopkeeper registration (shopSchemas.js).
export const signupFields = {
    fullName: z.string().trim().min(2, 'validation.nameMin').max(60, 'validation.nameMax'),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .min(3, 'validation.usernameMin')
      .max(20, 'validation.usernameMax')
      .regex(/^[a-z][a-z0-9_]*$/, 'validation.usernameFormat'),
    phone,
    password,
    confirmPassword: z.string().min(1, 'validation.confirmRequired'),
};
export const passwordsMatch = [(v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'validation.passwordMismatch' }];

/** Customer sign-up: the phone is proved with an OTP, so there is no password to choose. */
export const signupSchema = z.object({
  fullName: signupFields.fullName,
  username: signupFields.username,
  phone,
  acceptedTerms: z.boolean().refine((v) => v, 'validation.termsRequired'),
});

/** Customer's own profile. */
export const profileSchema = z.object({ fullName: signupFields.fullName, username: signupFields.username });

export const phoneLoginSchema = z.object({ phone });

export const forgotSchema = z.object({ phone });

/** First password of an account made with a phone code. */
export const accountPasswordSchema = z
  .object({ newPassword: password, confirmPassword: z.string().min(1, 'validation.confirmRequired') })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ['confirmPassword'], message: 'validation.passwordMismatch' });

/** Signed-in change (first login with a temporary password). */
export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, 'validation.passwordRequired'), newPassword: password, confirmPassword: z.string().min(1, 'validation.confirmRequired') })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ['confirmPassword'], message: 'validation.passwordMismatch' })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ['newPassword'], message: 'validation.passwordSameAsOld' });

export const applicationLookupSchema = z.object({ phone });

export const resetSchema = z
  .object({ newPassword: password, confirmPassword: z.string().min(1, 'validation.confirmRequired') })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ['confirmPassword'], message: 'validation.passwordMismatch' });
