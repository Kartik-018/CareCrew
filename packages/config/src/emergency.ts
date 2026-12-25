import { z } from 'zod';

/** National numbers. Clinics can add their own numbers but cannot remove these. */
export const NATIONAL_EMERGENCY_NUMBER = '112';
export const TELE_MANAS_NUMBER = '14416';
export const TELE_MANAS_TOLL_FREE = '1-800-891-4416';

const phoneNumber = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9 -]*$/, 'Use digits, spaces and hyphens only')
  .refine((value) => {
    const digits = value.replace(/\D/g, '').length;
    return digits >= 3 && digits <= 15;
  }, 'Enter a number with 3 to 15 digits');

/** Emergency numbers a clinic can edit for each location. */
export const clinicEmergencyNumbersSchema = z.object({
  emergency: phoneNumber.optional(),
  ambulance: phoneNumber.optional(),
});
export type ClinicEmergencyNumbers = z.infer<typeof clinicEmergencyNumbersSchema>;
