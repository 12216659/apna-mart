// F8 delivery-partner form rules (mirror docs/API_CONTRACT_DRAFT.md; the backend re-validates).
import { z } from 'zod';

import { passwordsMatch, signupFields } from './authSchemas';

export const VEHICLES = ['bicycle', 'ebike', 'scooter', 'motorcycle'];
export const NEEDS_NUMBER = ['scooter', 'motorcycle'];
export const VEHICLE_NO_RE = /^[A-Z]{2}\s?\d{1,2}\s?[A-Z]{0,3}\s?\d{4}$/;

/** Upper-cases and keeps only letters, digits and single spaces. */
export const normaliseVehicleNumber = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ');

export const partnerRegisterSchema = z
  .object({
    ...signupFields,
    vehicleType: z.enum(VEHICLES, { message: 'rider.v.vehicleType' }),
    vehicleNumber: z.string().trim(),
  })
  .refine(...passwordsMatch)
  .refine((v) => !NEEDS_NUMBER.includes(v.vehicleType) || VEHICLE_NO_RE.test(v.vehicleNumber), { path: ['vehicleNumber'], message: 'rider.v.vehicleNumber' });

export const releaseReasons = ['vehicleIssue', 'tooFar', 'personal'];
