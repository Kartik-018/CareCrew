import type { AdjustableClock, Clock } from './clock';
import { newId, type Job } from './entities';
import { MINUTE_MS } from './time';

/** What the queue needs from a store. `claim` must be atomic, so two workers never run the same job. */
export interface JobStore {
  insert(job: Job): Promise<void>;
  update(job: Job): Promise<void>;
  /** Marks the earliest due job as running and returns it. Also returns running jobs whose lock has expired. */
  claim(now: Date, lockedUntil: Date): Promise<Job | undefined>;
  /** When the next waiting job is due. */
  nextRunAt(): Promise<Date | undefined>;
  waitingByKey(clinicId: string, key: string): Promise<Job | undefined>;
}

export type JobHandler = (job: Job) => Promise<void>;

export interface NewJob {
  clinicId: string;
  type: string;
  payload: Record<string, unknown>;
  runAt: Date;
  key?: string;
}

const RETRY_DELAYS_MS = [1, 5, 30, 120].map((minutes) => minutes * MINUTE_MS);
const LOCK_MS = 5 * MINUTE_MS;

/** Error text can contain patient details, so numbers are removed and the length is limited. */
function safeError(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error';
  return text.replace(/\d[\d\s-]{3,}\d/g, '[number]').slice(0, 200);
}

/** A stored queue. A job may run more than once after a crash, so handlers must be safe to repeat. */
export class JobQueue {
  readonly #store: JobStore;
  readonly #clock: Clock;
  readonly #handlers: Readonly<Record<string, JobHandler>>;
  readonly #onDead: (job: Job) => void;

  constructor(store: JobStore, clock: Clock, handlers: Readonly<Record<string, JobHandler>>, onDead: (job: Job) => void) {
    this.#store = store;
    this.#clock = clock;
    this.#handlers = handlers;
    this.#onDead = onDead;
  }

  /** Adds a job. If a job with the same key is waiting, that one is moved and updated instead. */
  async add(input: NewJob): Promise<Job> {
    const now = this.#clock.now().toISOString();
    const existing = input.key === undefined ? undefined : await this.#store.waitingByKey(input.clinicId, input.key);
    if (existing) {
      const moved: Job = { ...existing, type: input.type, payload: input.payload, runAt: input.runAt.toISOString(), updatedAt: now };
      await this.#store.update(moved);
      return moved;
    }
    const job: Job = { ...input, id: newId(), runAt: input.runAt.toISOString(), attempts: 0, status: 'waiting', createdAt: now, updatedAt: now };
    await this.#store.insert(job);
    return job;
  }

  async cancel(clinicId: string, key: string): Promise<void> {
    const job = await this.#store.waitingByKey(clinicId, key);
    if (job) await this.#store.update({ ...job, status: 'cancelled', updatedAt: this.#clock.now().toISOString() });
  }

  /** Runs every job that is due, in order. Returns how many ran. */
  async runDue(): Promise<number> {
    let count = 0;
    for (;;) {
      const now = this.#clock.now();
      const job = await this.#store.claim(now, new Date(now.getTime() + LOCK_MS));
      if (!job) return count;
      await this.#run(job);
      count += 1;
    }
  }

  /** Moves a clock forward and runs each job at the moment it was due, as if the time had really passed. */
  async fastForward(clock: AdjustableClock, target: Date): Promise<number> {
    let count = await this.runDue();
    for (;;) {
      const next = await this.#store.nextRunAt();
      if (!next || next > target) break;
      if (next > clock.now()) clock.advanceTo(next);
      count += await this.runDue();
    }
    if (target > clock.now()) clock.advanceTo(target);
    return count;
  }

  async #run(job: Job): Promise<void> {
    const attempts = job.attempts + 1;
    try {
      const handler = this.#handlers[job.type];
      if (!handler) throw new Error(`No handler for job type "${job.type}"`);
      await handler(job);
      await this.#store.update({ ...job, attempts, status: 'done', lockedUntil: undefined, updatedAt: this.#clock.now().toISOString() });
    } catch (error) {
      const now = this.#clock.now();
      const delay = RETRY_DELAYS_MS[attempts - 1];
      const failed: Job = {
        ...job,
        attempts,
        lockedUntil: undefined,
        lastError: safeError(error),
        updatedAt: now.toISOString(),
        ...(delay === undefined ? { status: 'dead' } : { status: 'waiting', runAt: new Date(now.getTime() + delay).toISOString() }),
      };
      await this.#store.update(failed);
      if (failed.status === 'dead') this.#onDead(failed);
    }
  }
}
