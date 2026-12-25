import { DEFAULT_RATES, istDayAt, toIst, type AgentId, type AgentRun } from '@carecrew/core';
import { Desk, OfficeProblem } from './desk';

export interface RunRow {
  id: string;
  at: string;
  agent: AgentId;
  trigger: string;
  input: string;
  output?: string;
  decision: string;
  reasons: string[];
  tools: { name: string; ok: boolean }[];
}
export type RunFilter = 'all' | 'stopped' | 'failed';
export interface JobRow {
  id: string;
  type: string;
  status: string;
  attempts: number;
  runAt: string;
  error?: string;
}
/** Estimates for this calendar month, in paise. */
export interface MonthCosts {
  ai: number;
  aiReads: number;
  templates: number;
  templateMessages: number;
  replies: number;
  replyMessages: number;
}

const PAGE = 100;
const isStopped = ({ decision }: AgentRun) => decision === 'block' || decision === 'needs_approval';
const isFailed = ({ decision, tools }: AgentRun) => decision.startsWith('failed') || decision.startsWith('second_opinion_missing') || decision === 'guidance_not_delivered' || tools.some((tool) => !tool.ok);

/** What the agents did and what went wrong. Names, numbers and links in it were masked when it was saved. */
export class LogDesk extends Desk {
  async runs({ filter = 'all', agent, before }: { filter?: RunFilter; agent?: AgentId; before?: string } = {}): Promise<{ rows: RunRow[]; next?: string }> {
    await this.require('logs.view', 'agentRuns');
    const found = (await this.store.agentRuns.list({ where: agent ? { agent } : {}, descending: true })).filter(
      (run) => (before === undefined || run.createdAt < before) && (filter === 'all' || (filter === 'stopped' ? isStopped(run) : isFailed(run))),
    );
    const page = found.slice(0, PAGE);
    await this.audit('view', 'agentRuns');
    return {
      next: found.length > PAGE ? page.at(-1)?.createdAt : undefined,
      rows: page.map((run) => ({
        id: run.id,
        at: run.createdAt,
        agent: run.agent,
        trigger: run.trigger,
        input: run.input,
        output: run.output,
        decision: run.decision.split(':')[0] ?? run.decision,
        reasons: [...run.violations.map((violation) => violation.reason), ...(run.decision.includes(': ') ? [run.decision.split(': ').slice(1).join(': ')] : [])],
        tools: run.tools,
      })),
    };
  }

  /** Planned work that failed for good, and what comes next. */
  async jobs(): Promise<{ dead: JobRow[]; next: JobRow[]; waiting: number }> {
    await this.require('logs.view', 'jobs');
    const [dead, waiting] = await Promise.all([this.store.jobs.list({ where: { status: 'dead' }, orderBy: 'updatedAt', descending: true }), this.store.jobs.list({ where: { status: 'waiting' }, orderBy: 'runAt' })]);
    const row = ({ id, type, status, attempts, runAt, lastError }: (typeof dead)[number]): JobRow => ({ id, type, status, attempts, runAt, error: lastError });
    return { dead: dead.slice(0, PAGE).map(row), next: waiting.slice(0, 10).map(row), waiting: waiting.length };
  }

  /** Tries a failed job again now, with all its attempts. */
  async retry(jobId: string): Promise<void> {
    const job = await this.#dead(jobId);
    const isReplaced = job.key !== undefined && (await this.store.jobs.list({ where: { status: 'waiting', key: job.key }, limit: 1 })).length > 0;
    // A newer job already does this work.
    if (isReplaced) throw new OfficeProblem('handled');
    await this.store.jobs.update(jobId, { status: 'waiting', attempts: 0, runAt: this.now(), lastError: undefined, updatedAt: this.now() });
    await this.audit('update', 'jobs', jobId, undefined, 'Tried again');
  }

  async dismiss(jobId: string): Promise<void> {
    await this.#dead(jobId);
    await this.store.jobs.update(jobId, { status: 'cancelled', updatedAt: this.now() });
    await this.audit('update', 'jobs', jobId, undefined, 'Dismissed');
  }

  async costs(): Promise<MonthCosts> {
    await this.require('logs.view', 'agentRuns');
    const now = this.clock.now();
    const since = istDayAt(now, 1 - toIst(now).day).toISOString();
    const [[clinic], runs, messages] = await Promise.all([this.store.clinics.list({ limit: 1 }), this.store.agentRuns.list(), this.store.messages.list({ where: { direction: 'outbound' } })]);
    const rates = clinic?.rates ?? DEFAULT_RATES;
    const read = runs.filter((run) => run.createdAt >= since && run.costPaise > 0);
    const sent = messages.filter((message) => message.sentAt >= since);
    const templateMessages = sent.filter((message) => message.templateId !== undefined).length;
    const replyMessages = sent.length - templateMessages;
    return {
      ai: read.reduce((sum, run) => sum + run.costPaise, 0),
      aiReads: read.length,
      templates: templateMessages * rates.template,
      templateMessages,
      replies: Math.max(0, replyMessages - rates.freeReplies) * rates.reply,
      replyMessages,
    };
  }

  async #dead(jobId: string) {
    await this.require('logs.view', 'jobs', jobId);
    const job = await this.store.jobs.get(jobId);
    if (job?.status !== 'dead') throw new OfficeProblem('handled');
    return job;
  }
}
