'use client';

import {
  Bell,
  CalendarDays,
  ClipboardList,
  Clock,
  CreditCard,
  FileText,
  HeartPulse,
  Headset,
  type LucideIcon,
  MessageCircle,
  Play,
  Send,
  ShieldCheck,
  Siren,
  Sparkles,
  Square,
  Star,
  UserPlus,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useEffect, useRef, useState } from 'react';
import { approveDraft, clinicEvent, loadSimulator, sendAsPatient, skipTime, type SimulatorState } from '@/server/simulator';
import { LinkedText } from './linked-text';
import { SCRIPT_NAMES, SCRIPTS, type ScriptName, type Step } from './simulator-scripts';

const AGENTS: Readonly<Record<string, { icon: LucideIcon; color: string }>> = {
  safety: { icon: Siren, color: '#0e7490' },
  front_desk: { icon: Headset, color: '#0e5a5f' },
  scheduler: { icon: CalendarDays, color: '#3f6212' },
  pre_visit: { icon: ClipboardList, color: '#7c5e10' },
  reports: { icon: FileText, color: '#1d4ed8' },
  follow_up: { icon: HeartPulse, color: '#6d28d9' },
  billing: { icon: CreditCard, color: '#92400e' },
  feedback: { icon: Star, color: '#9d174d' },
  supervisor: { icon: ShieldCheck, color: '#334155' },
  staff_assistant: { icon: Sparkles, color: '#475569' },
};

const EMPTY: SimulatorState = { now: '', messages: [], runs: [], alerts: [], waiting: [] };
const STEP_PAUSE_MS = 1_600;
const SCENE_PAUSE_MS = 4_500;
const REFRESH_MS = 4_000;
/** This tab remembers its patient, so a presenter can open the staff screens and come back to the same chat. */
const PHONE_KEY = 'carecrew-simulator-phone';
const newPhone = () => `+9110009${String(Math.floor(Math.random() * 100_000)).padStart(5, '0')}`;

/** Waits, or stops early when the demo is cancelled. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });
}

export function Simulator() {
  const t = useTranslations();
  const region = useLocale() === 'hi' ? 'hi-IN' : 'en-IN';
  const [phone, setPhone] = useState<string>();
  const [state, setState] = useState(EMPTY);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [scene, setScene] = useState<ScriptName>();
  const [playing, setPlaying] = useState(false);
  const demo = useRef<AbortController>(undefined);
  /** Counts actions, so a slow refresh can never replace a newer result. */
  const actions = useRef(0);
  const chatEnd = useRef<HTMLDivElement>(null);

  const start = async () => {
    const next = newPhone();
    actions.current++;
    setPhone(next);
    sessionStorage.setItem(PHONE_KEY, next);
    setState(await loadSimulator(next));
    return next;
  };

  useEffect(() => {
    let isCurrent = true;
    const first = sessionStorage.getItem(PHONE_KEY) ?? newPhone();
    loadSimulator(first).then(
      (loaded) => {
        if (!isCurrent) return;
        sessionStorage.setItem(PHONE_KEY, first);
        setPhone(first);
        setState(loaded);
      },
      () => isCurrent && setError(true),
    );
    return () => {
      isCurrent = false;
      demo.current?.abort();
    };
  }, []);

  // Shows what staff do in another window, such as a doctor's answer.
  useEffect(() => {
    if (!phone || busy || playing) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const before = actions.current;
      loadSimulator(phone).then(
        (loaded) => before === actions.current && setState(loaded),
        () => undefined,
      );
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [phone, busy, playing]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [state.messages.length]);

  const act = async (work: () => Promise<SimulatorState>) => {
    actions.current++;
    setBusy(true);
    setError(false);
    try {
      const next = await work();
      setState(next);
      return next;
    } catch {
      setError(true);
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const runStep = (target: string, step: Step, current: SimulatorState) => {
    if ('say' in step) return act(() => sendAsPatient(target, step.say));
    if ('skip' in step) return act(() => skipTime(target, step.skip));
    if ('clinic' in step) return act(() => clinicEvent(target, step.clinic));
    if ('sayCode' in step) return act(() => sendAsPatient(target, current.sms?.code ?? ''));
    const draft = current.waiting.find((item) => item.kind === 'approval');
    return draft ? act(() => approveDraft(target, draft.id)) : Promise.resolve(current);
  };

  const play = async (names: readonly ScriptName[]) => {
    demo.current?.abort();
    const controller = new AbortController();
    demo.current = controller;
    const { signal } = controller;
    setPlaying(true);
    for (const [index, name] of names.entries()) {
      if (index > 0) await pause(SCENE_PAUSE_MS, signal);
      if (signal.aborted) break;
      setScene(name);
      let current: SimulatorState | undefined = EMPTY;
      const target = await start().catch(() => undefined);
      if (!target) {
        setError(true);
        break;
      }
      for (const step of SCRIPTS[name]) {
        await pause(STEP_PAUSE_MS, signal);
        if (signal.aborted) break;
        current = await runStep(target, step, current);
        if (!current) return stop();
      }
    }
    if (demo.current === controller) {
      demo.current = undefined;
      setPlaying(false);
    }
  };

  const stop = () => {
    demo.current?.abort();
    demo.current = undefined;
    setPlaying(false);
    setScene(undefined);
  };

  const show = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(region, { timeZone: 'Asia/Kolkata', ...options }).format(new Date(iso));
  const time = (iso: string) => show(iso, { hour: 'numeric', minute: '2-digit' });
  const day = (iso: string) => show(iso, { weekday: 'long', day: 'numeric', month: 'long' });
  const locked = busy || !phone;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">{t('simulator.title')}</h1>
          <p className="text-muted mt-1">{t('simulator.intro')}</p>
        </div>
        {playing ? (
          <button type="button" className="button-quiet" onClick={stop}>
            <Square aria-hidden className="size-4" />
            {t('simulator.stopGuided')}
          </button>
        ) : (
          <button type="button" className="button-primary" disabled={locked} onClick={() => void play(SCRIPT_NAMES)}>
            <Play aria-hidden className="size-4" />
            {t('simulator.guided')}
          </button>
        )}
      </div>

      <section aria-label={t('simulator.scripts')} className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
        {SCRIPT_NAMES.map((name) => (
          <button key={name} type="button" className="button-quiet shrink-0" aria-pressed={scene === name} disabled={locked} onClick={() => void play([name])}>
            {t(`scripts.${name}.title`)}
          </button>
        ))}
      </section>

      <div aria-live="polite" className="space-y-3">
        {scene && <p className="border-accent bg-surface arrive rounded-xl border-l-4 px-4 py-3">{t(`scripts.${scene}.caption`)}</p>}
        {error && <p className="border-warning bg-surface rounded-xl border-l-4 px-4 py-3">{t('simulator.failed')}</p>}
      </div>
      <div role="alert" className="space-y-3">
        {state.alerts.map((alert) =>
          alert.level === 'emergency' ? (
            <div key={alert.id} className="bg-emergency text-on-emergency arrive flex gap-3 rounded-2xl p-4">
              <Siren aria-hidden className="size-6 shrink-0" />
              <div>
                <p className="font-semibold">{t('simulator.emergency')}</p>
                <p className="text-sm">{t(alert.delivered ? 'simulator.emergencyDetail' : 'simulator.guidanceFailed')}</p>
              </div>
            </div>
          ) : (
            <div key={alert.id} className="border-warning bg-surface arrive flex gap-3 rounded-2xl border p-4">
              <Bell aria-hidden className="text-warning size-5 shrink-0" />
              <p>{t('simulator.gentle')}</p>
            </div>
          ),
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <section aria-label={t('simulator.phone')} className="border-border bg-surface flex h-[34rem] flex-col overflow-hidden rounded-[2rem] border shadow-sm">
          <div className="bg-primary text-on-primary flex items-center gap-3 px-5 py-3">
            <MessageCircle aria-hidden className="size-5" />
            <span className="flex-1 font-medium">{t('simulator.phone')}</span>
            {state.now && <span className="text-sm">{time(state.now)}</span>}
          </div>
          {state.sms && (
            <p key={state.sms.code} role="status" className="border-accent bg-surface arrive border-b-2 px-4 py-2 text-sm">
              <span className="font-semibold">SMS</span> {state.sms.text}
            </p>
          )}
          <div className="bg-background flex-1 space-y-2 overflow-y-auto p-4" role="log">
            {state.messages.length === 0 && <p className="text-muted py-16 text-center text-sm">{t('simulator.empty')}</p>}
            {state.messages.map((message, index) => {
              const previous = state.messages[index - 1];
              return (
                <Fragment key={message.id}>
                  {(!previous || day(previous.at) !== day(message.at)) && <p className="text-muted py-1 text-center text-xs">{day(message.at)}</p>}
              <div className={`arrive flex ${message.mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-[0.95rem] ${message.mine ? 'bg-bubble' : 'bg-surface border-border border'}`}>
                  <p className="break-words whitespace-pre-wrap">
                    <LinkedText text={message.text} />
                  </p>
                  <p className="text-muted mt-1 text-right text-xs">{time(message.at)}</p>
                </div>
              </div>
                </Fragment>
              );
            })}
            <div ref={chatEnd} />
          </div>
          <form
            className="border-border flex gap-2 border-t p-3"
            onSubmit={(event) => {
              event.preventDefault();
              const message = text.trim();
              if (!phone || !message) return;
              stop();
              setText('');
              void act(() => sendAsPatient(phone, message));
            }}
          >
            <input
              className="border-border bg-background min-h-11 min-w-0 flex-1 rounded-xl border px-3"
              value={text}
              maxLength={1000}
              onChange={(event) => setText(event.target.value)}
              aria-label={t('simulator.placeholder')}
              placeholder={t('simulator.placeholder')}
            />
            <button type="submit" className="button-primary" disabled={locked || !text.trim()} aria-label={t('simulator.send')}>
              <Send aria-hidden className="size-4" />
            </button>
          </form>
        </section>

        <div className="space-y-5">
          <section className="card flex flex-wrap items-center gap-3">
            <Clock aria-hidden className="text-muted size-5" />
            <div className="mr-auto">
              <p className="text-muted text-xs">{t('simulator.time')}</p>
              <p className="font-medium">{state.now ? `${day(state.now)}, ${time(state.now)}` : '…'}</p>
            </div>
            <button type="button" className="button-quiet" disabled={locked} onClick={() => phone && void act(() => skipTime(phone, 'hour'))}>
              {t('simulator.skipHour')}
            </button>
            <button type="button" className="button-quiet" disabled={locked} onClick={() => phone && void act(() => skipTime(phone, 'morning'))}>
              {t('simulator.skipMorning')}
            </button>
            <button type="button" className="button-quiet" disabled={locked} onClick={() => (stop(), void start().catch(() => setError(true)))}>
              <UserPlus aria-hidden className="size-4" />
              {t('simulator.newPatient')}
            </button>
          </section>

          {state.waiting.length > 0 && (
            <section className="card">
              <h2 className="text-lg font-semibold">{t('simulator.waiting')}</h2>
              <ul className="mt-3 space-y-3">
                {state.waiting.map((item) => (
                  <li key={item.id} className="border-border arrive rounded-xl border p-3">
                    <p className="text-sm font-medium">{t(item.kind === 'approval' ? 'simulator.approval' : item.kind === 'clinical' ? 'simulator.clinical' : 'simulator.frontDesk')}</p>
                    {item.text && <p className="text-muted mt-1 text-sm">{item.text}</p>}
                    {item.kind === 'approval' && (
                      <button type="button" className="button-primary mt-3" disabled={locked} onClick={() => phone && void act(() => approveDraft(phone, item.id))}>
                        {t('simulator.approve')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <h2 className="text-lg font-semibold">{t('simulator.crew')}</h2>
            {state.runs.length === 0 ? (
              <p className="text-muted mt-2 text-sm">{t('simulator.crewEmpty')}</p>
            ) : (
              <ol className="mt-4 space-y-4">
                {state.runs.toReversed().map((run) => {
                  const { icon: Icon, color } = AGENTS[run.agent] ?? { icon: Sparkles, color: '#475569' };
                  const decision = `decisions.${run.decision}` as Parameters<typeof t>[0];
                  return (
                    <li key={run.id} className="arrive flex gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full text-white" style={{ backgroundColor: color }}>
                        <Icon aria-hidden className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium">
                          {t(`agents.${run.agent}` as Parameters<typeof t>[0])} <span className="text-muted ml-1 text-xs font-normal">{time(run.at)}</span>
                        </p>
                        {run.actions.map((action) => {
                          const label = `actions.${action}` as Parameters<typeof t>[0];
                          return (
                            <p key={action} className="text-sm">
                              {t.has(label) ? t(label) : action}
                            </p>
                          );
                        })}
                        <p className={run.actions.length > 0 ? 'text-muted text-sm' : 'text-sm'}>{t.has(decision) ? t(decision) : run.decision}</p>
                        {run.reasons.map((reason) => (
                          <p key={reason} className="text-muted text-sm">
                            {reason}
                          </p>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
