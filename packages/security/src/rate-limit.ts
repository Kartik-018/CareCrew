export interface RateLimit {
  /** How many tries are allowed in each window. */
  limit: number;
  windowMs: number;
  now?: () => number;
}

const MAX_KEYS = 10_000;

/** Limits how often something can be tried. Counts live in memory, so each running copy of the app counts for itself. */
export class RateLimiter {
  readonly #limit: number;
  readonly #windowMs: number;
  readonly #now: () => number;
  readonly #tries = new Map<string, number[]>();

  constructor({ limit, windowMs, now = Date.now }: RateLimit) {
    this.#limit = limit;
    this.#windowMs = windowMs;
    this.#now = now;
  }

  /** Counts one try. Returns false if there were too many. Refused tries are not counted, so waiting always helps. */
  allow(key: string): boolean {
    const now = this.#now();
    const recent = this.#recent(key, now);
    if (recent.length >= this.#limit) return false;
    this.#tries.delete(key);
    this.#tries.set(key, [...recent, now]);
    if (this.#tries.size > MAX_KEYS) this.#makeRoom(now);
    return true;
  }

  /** Forgets the tries, for example after a correct password. */
  clear(key: string): void {
    this.#tries.delete(key);
  }

  #recent(key: string, now: number): number[] {
    return (this.#tries.get(key) ?? []).filter((time) => time > now - this.#windowMs);
  }

  /** Keys are in the order of their last try, so the first ones are the oldest. */
  #makeRoom(now: number): void {
    for (const key of this.#tries.keys()) {
      if (this.#tries.size <= MAX_KEYS && this.#recent(key, now).length > 0) return;
      this.#tries.delete(key);
    }
  }
}
