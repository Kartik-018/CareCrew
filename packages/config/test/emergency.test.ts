import { describe, expect, it } from 'vitest';
import {
  clinicEmergencyNumbersSchema,
  NATIONAL_EMERGENCY_NUMBER,
  TELE_MANAS_NUMBER,
  TELE_MANAS_TOLL_FREE,
} from '../src/index';

describe('emergency numbers', () => {
  it('keeps the national numbers from the safety rules', () => {
    expect([NATIONAL_EMERGENCY_NUMBER, TELE_MANAS_NUMBER, TELE_MANAS_TOLL_FREE]).toEqual(['112', '14416', '1-800-891-4416']);
  });

  it.each(['108', '+91 79 4000 0000', '1-800-891-4416'])('accepts %s', (ambulance) => {
    expect(clinicEmergencyNumbersSchema.safeParse({ ambulance }).success).toBe(true);
  });

  it.each(['', '12', 'call us', '1234567890123456'])('rejects "%s"', (ambulance) => {
    expect(clinicEmergencyNumbersSchema.safeParse({ ambulance }).success).toBe(false);
  });
});
