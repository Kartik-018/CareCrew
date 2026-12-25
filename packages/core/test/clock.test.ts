import { describe, expect, it } from 'vitest';
import { AdjustableClock, ageOn, fixedClock, fromIst, HOUR_MS, istDateKey, istDayAt, toIst } from '../src/index';

describe('AdjustableClock', () => {
  it('moves forward by a duration and to a date', () => {
    const clock = fixedClock(fromIst(2026, 12, 25, 18));
    clock.advanceBy(HOUR_MS);
    expect(clock.now()).toEqual(fromIst(2026, 12, 25, 19));
    clock.advanceTo(istDayAt(clock.now(), 1, 9));
    expect(clock.now()).toEqual(fromIst(2026, 12, 26, 9));
  });

  it('refuses to move backwards', () => {
    const clock = fixedClock(fromIst(2026, 12, 25, 18));
    expect(() => clock.advanceTo(fromIst(2026, 12, 25, 17))).toThrow(RangeError);
    expect(() => clock.advanceBy(Number.NaN)).toThrow(RangeError);
  });

  it('keeps running after a skip and can be reset', () => {
    let base = 1_000;
    const clock = new AdjustableClock({ now: () => new Date(base) });
    clock.advanceBy(500);
    base += 100;
    expect(clock.now().getTime()).toBe(1_600);
    clock.reset();
    expect(clock.now().getTime()).toBe(1_100);
  });
});

describe('India time', () => {
  it('uses the Indian calendar day near midnight', () => {
    const justAfterMidnight = new Date('2026-12-25T18:31:00Z');
    expect(istDateKey(justAfterMidnight)).toBe('2026-12-26');
    expect(toIst(justAfterMidnight)).toMatchObject({ hour: 0, minute: 1, weekday: 6 });
  });

  it('rolls over months and years', () => {
    expect(istDateKey(istDayAt(fromIst(2026, 12, 31, 22), 1, 9))).toBe('2027-01-01');
    expect(istDateKey(istDayAt(fromIst(2028, 2, 28, 10), 1))).toBe('2028-02-29');
  });

  it('counts age by completed years, so a patient turns 18 on the birthday', () => {
    expect(ageOn('2008-12-26', fromIst(2026, 12, 25, 23, 59))).toBe(17);
    expect(ageOn('2008-12-26', fromIst(2026, 12, 26))).toBe(18);
    expect(() => ageOn('26/12/2008', fromIst(2026, 12, 26))).toThrow(RangeError);
  });
});
