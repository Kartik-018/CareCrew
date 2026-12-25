import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS, fixedClock, fromIst, HOUR_MS, jobSchema, JobQueue, MINUTE_MS, type Job, type JobHandler, type JobStore } from '../src/index';

class MemoryJobs implements JobStore {
  readonly jobs = new Map<string, Job>();
  insert(job: Job) {
    this.jobs.set(job.id, jobSchema.parse(job));
    return Promise.resolve();
  }
  update = this.insert.bind(this);
  claim(now: Date, lockedUntil: Date) {
    const time = now.toISOString();
    const job = [...this.jobs.values()]
      .filter((j) => (j.status === 'waiting' && j.runAt <= time) || (j.status === 'running' && (j.lockedUntil ?? '') <= time))
      .sort((a, b) => a.runAt.localeCompare(b.runAt))[0];
    if (!job) return Promise.resolve(undefined);
    const claimed: Job = { ...job, status: 'running', lockedUntil: lockedUntil.toISOString() };
    this.jobs.set(job.id, claimed);
    return Promise.resolve(claimed);
  }
  nextRunAt() {
    const times = [...this.jobs.values()].filter((j) => j.status === 'waiting').map((j) => j.runAt).sort();
    return Promise.resolve(times[0] === undefined ? undefined : new Date(times[0]));
  }
  waitingByKey(clinicId: string, key: string) {
    return Promise.resolve([...this.jobs.values()].find((j) => j.status === 'waiting' && j.clinicId === clinicId && j.key === key));
  }
}

const start = fromIst(2026, 12, 25, 18);
const later = (ms: number) => new Date(start.getTime() + ms);
const job = (type: string, runAt: Date, key?: string) => ({ clinicId: 'c1', type, payload: {}, runAt, key });

describe('JobQueue', () => {
  let store: MemoryJobs;
  let clock: ReturnType<typeof fixedClock>;
  let ran: string[];
  const onDead = vi.fn();
  const queueWith = (handlers: Record<string, JobHandler>) => new JobQueue(store, clock, handlers, onDead);
  const record: JobHandler = (j) => {
    ran.push(`${j.type}@${(clock.now().getTime() - start.getTime()) / HOUR_MS}h`);
    return Promise.resolve();
  };

  beforeEach(() => {
    store = new MemoryJobs();
    clock = fixedClock(start);
    ran = [];
    onDead.mockClear();
  });

  it('runs only due jobs, earliest first', async () => {
    const queue = queueWith({ a: record, b: record, c: record });
    await queue.add(job('b', later(-1)));
    await queue.add(job('c', later(HOUR_MS)));
    await queue.add(job('a', later(-2)));
    expect(await queue.runDue()).toBe(2);
    expect(ran).toEqual(['a@0h', 'b@0h']);
  });

  it('fast-forwards through jobs at their own times, including jobs added on the way', async () => {
    const queue: JobQueue = queueWith({
      first: async (j) => {
        await record(j);
        await queue.add(job('second', new Date(clock.now().getTime() + 2 * HOUR_MS)));
      },
      second: record,
      nextWeek: record,
    });
    await queue.add(job('first', later(HOUR_MS)));
    await queue.add(job('nextWeek', later(7 * DAY_MS)));
    expect(await queue.fastForward(clock, later(DAY_MS))).toBe(2);
    expect(ran).toEqual(['first@1h', 'second@3h']);
    expect(clock.now()).toEqual(later(DAY_MS));
  });

  it('keeps one waiting job per key and clinic, and can cancel it', async () => {
    const queue = queueWith({ remind: record });
    await queue.add(job('remind', later(HOUR_MS), 'reminder:1'));
    await queue.add(job('remind', later(2 * HOUR_MS), 'reminder:1'));
    await queue.add({ ...job('remind', later(HOUR_MS), 'reminder:1'), clinicId: 'c2' });
    expect(store.jobs.size).toBe(2);
    await queue.cancel('c1', 'reminder:1');
    await queue.fastForward(clock, later(DAY_MS));
    expect(ran).toEqual(['remind@1h']);
  });

  it('retries with growing delays and then reports a dead job without patient numbers', async () => {
    const send = vi.fn(() => Promise.reject(new Error('could not reach +91 98765 43210')));
    const queue = queueWith({ send });
    await queue.add(job('send', start));
    await queue.fastForward(clock, later(DAY_MS));
    expect(send).toHaveBeenCalledTimes(5);
    expect(onDead).toHaveBeenCalledOnce();
    const [dead] = [...store.jobs.values()];
    expect(dead).toMatchObject({ status: 'dead', attempts: 5 });
    expect(dead?.lastError).not.toMatch(/\d{4}/);
  });

  it('recovers after one failure', async () => {
    let calls = 0;
    const queue = queueWith({ send: () => (++calls === 1 ? Promise.reject(new Error('busy')) : Promise.resolve()) });
    await queue.add(job('send', start));
    await queue.runDue();
    expect(await queue.runDue()).toBe(0);
    await queue.fastForward(clock, later(MINUTE_MS));
    expect([...store.jobs.values()][0]).toMatchObject({ status: 'done', attempts: 2 });
  });

  it('picks up a job again when a worker stopped halfway', async () => {
    const queue = queueWith({ a: record });
    await queue.add(job('a', start));
    await store.claim(start, later(5 * MINUTE_MS));
    expect(await queue.runDue()).toBe(0);
    clock.advanceBy(5 * MINUTE_MS);
    expect(await queue.runDue()).toBe(1);
  });

  it('treats an unknown job type as a failure instead of dropping it', async () => {
    const queue = queueWith({});
    await queue.add(job('typo', start));
    await queue.runDue();
    expect([...store.jobs.values()][0]).toMatchObject({ status: 'waiting', lastError: expect.stringContaining('typo') as string });
  });
});
