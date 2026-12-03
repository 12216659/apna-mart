// Address form pre-checks (backend enforces the same rules – docs/API_CONTRACT_DRAFT.md).
import { z } from 'zod';

const req = (key) => z.string().trim().min(1, key).max(120, key);

export const addressSchema = z.object({
  type: z.enum(['home', 'work', 'other']),
  house: req('validation.houseRequired'),
  street: z.string().trim().max(120).optional().default(''),
  area: req('validation.areaRequired'),
  city: req('validation.cityRequired'),
  state: req('validation.stateRequired'),
  postalCode: z.string().trim().regex(/^[1-9]\d{5}$/, 'validation.postalCodeInvalid'),
  landmark: z.string().trim().max(120).optional().default(''),
});
