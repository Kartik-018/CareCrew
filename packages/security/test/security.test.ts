import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ROLES, type Role } from '@carecrew/core';
import { assertCan, can, canSeePatient, Cipher, maskName, maskPhone, maskText, type StaffIdentity } from '../src/index';

const key = randomBytes(32).toString('base64');
const staff = (role: Role, doctorId?: string): StaffIdentity => ({ staffId: 's1', clinicId: 'c1', role, doctorId });

describe('Cipher', () => {
  const cipher = new Cipher(key);

  it('returns the original text, including Hindi, and hides it in between', () => {
    const text = 'सीने में दर्द, +919876543210 😊';
    const encrypted = cipher.encrypt(text, 'c1:patients:p1');
    expect(encrypted).not.toContain('9876543210');
    expect(cipher.encrypt(text, 'c1:patients:p1')).not.toBe(encrypted);
    expect(cipher.decrypt(encrypted, 'c1:patients:p1')).toBe(text);
  });

  it('rejects a value that was moved, changed, cut short or made with another key', () => {
    const encrypted = cipher.encrypt('secret', 'c1:patients:p1');
    expect(() => cipher.decrypt(encrypted, 'c1:patients:p2')).toThrow();
    expect(() => cipher.decrypt(encrypted.slice(0, -3) + 'AAA', 'c1:patients:p1')).toThrow();
    expect(() => cipher.decrypt('v1.AAAA', 'c1:patients:p1')).toThrow();
    expect(() => cipher.decrypt('plain text', 'c1:patients:p1')).toThrow();
    expect(() => new Cipher(randomBytes(32).toString('base64')).decrypt(encrypted, 'c1:patients:p1')).toThrow();
  });

  it('makes stable fingerprints that differ by clinic', () => {
    expect(cipher.fingerprint('+919876543210', 'c1')).toBe(cipher.fingerprint('+919876543210', 'c1'));
    expect(cipher.fingerprint('+919876543210', 'c1')).not.toBe(cipher.fingerprint('+919876543210', 'c2'));
  });

  it('refuses a short key', () => {
    expect(() => new Cipher(randomBytes(16).toString('base64'))).toThrow();
  });
});

describe('masking', () => {
  it('hides most of a phone number and a name', () => {
    expect(maskPhone('+919876543210')).toBe('+91 ••••• ••210');
    expect(maskPhone('112')).toBe('•••');
    expect(maskName('Rohan Shah')).toBe('R•••• S•••');
    expect(maskName('प्रिया')).not.toContain('या');
  });

  it('removes identifiers from free text', () => {
    const text = 'Rohan here, dob 12/05/1990, call 98765 43210 or rohan@example.test, link https://x.test/r/abc';
    const masked = maskText(text, ['Rohan Shah']);
    expect(masked).toBe('[name] here, dob [date], call [number] or [email], link [link]');
    expect(maskText('born 15 aug 1990 or 3rd March, 2001')).toBe('born [date] or [date]');
    expect(maskText('Sat, 26 Dec, 10:00 am or 27 dec 11 am, born 15 aug 90')).toBe('Sat, 26 Dec, 10:00 am or 27 dec 11 am, born [date]');
  });

  it('keeps times, prices and tokens readable', () => {
    expect(maskText('kal 5:30 baje, fee 600, token 12', ['Rohan Shah'])).toBe('kal 5:30 baje, fee 600, token 12');
  });
});

describe('access', () => {
  it.each(['receptionist', 'billing', 'manager', 'admin'] as const)('%s cannot see clinical messages or report contents', (role) => {
    for (const permission of ['clinical.view', 'clinical.reply', 'reports.view_contents'] as const) {
      expect(can(staff(role), permission)).toBe(false);
      expect(() => assertCan(staff(role), permission)).toThrow(/does not have access/);
    }
  });

  it('lets every role handle an emergency', () => {
    for (const role of ROLES) expect(can(staff(role), 'emergencies.handle')).toBe(true);
  });

  it('shows doctors only their own patients, and nobody another clinic', () => {
    expect(canSeePatient(staff('doctor', 'd1'), { clinicId: 'c1' }, ['d1', 'd2'])).toBe(true);
    expect(canSeePatient(staff('doctor', 'd1'), { clinicId: 'c1' }, ['d2'])).toBe(false);
    expect(canSeePatient(staff('doctor'), { clinicId: 'c1' }, ['d1'])).toBe(false);
    expect(canSeePatient(staff('receptionist'), { clinicId: 'c1' }, [])).toBe(true);
    expect(canSeePatient(staff('receptionist'), { clinicId: 'c2' }, [])).toBe(false);
    expect(canSeePatient(staff('manager'), { clinicId: 'c1' }, [])).toBe(false);
  });
});
