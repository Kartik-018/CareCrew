/** The only source of time for agents, jobs and reminders. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/**
 * Follows a base clock and can be moved forward, for example to "tomorrow 9 am" in the simulator.
 * It never moves backwards, so jobs cannot run twice.
 */
export class AdjustableClock implements Clock {
  readonly #base: Clock;
  #offsetMs: number;

  constructor(base: Clock = systemClock, offsetMs = 0) {
    this.#base = base;
    this.#offsetMs = offsetMs;
  }

  now(): Date {
    return new Date(this.#base.now().getTime() + this.#offsetMs);
  }

  get offsetMs(): number {
    return this.#offsetMs;
  }

  advanceBy(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('The clock can only move forward');
    this.#offsetMs += ms;
  }

  advanceTo(target: Date): void {
    this.advanceBy(target.getTime() - this.now().getTime());
  }

  /** Returns to the base clock's time. Only for resetting demo data. */
  reset(): void {
    this.#offsetMs = 0;
  }
}

/** A clock that stands still until it is moved. Used in tests. */
export function fixedClock(start: Date): AdjustableClock {
  const time = start.getTime();
  return new AdjustableClock({ now: () => new Date(time) });
}
