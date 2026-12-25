import { z } from 'zod';

/** A phone number as people type it. Ten digits are an Indian number, and others need their country code. */
export const phoneInput = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .transform((value) => (/^\d{10}$/.test(value) ? `+91${value}` : value))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));
