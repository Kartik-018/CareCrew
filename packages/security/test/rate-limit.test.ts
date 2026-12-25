import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../src/index';

describe('RateLimiter', () => {
  it('stops after the limit, for each key, until enough time has passed', () => {
    let now = 0;
    const limiter = new RateLimiter({ limit: 2, windowMs: 1_000, now: () => now });
    expect([limiter.allow('a'), limiter.allow('a'), limiter.allow('a'), limiter.allow('b')]).toEqual([true, true, false, true]);
    now = 999;
    expect(limiter.allow('a')).toBe(false);
    now = 1_000;
    expect(limiter.allow('a')).toBe(true);
  });

  it('forgets a key that is cleared', () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: 1_000 });
    limiter.allow('a');
    limiter.clear('a');
    expect(limiter.allow('a')).toBe(true);
  });

  it('keeps the busiest keys when an attacker uses thousands of them', () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: 60_000, now: () => 0 });
    for (let index = 0; index < 10_050; index++) limiter.allow(`key${index}`);
    expect(limiter.allow('key0')).toBe(true);
    expect(limiter.allow('key10049')).toBe(false);
  });
});
