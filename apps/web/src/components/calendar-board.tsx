'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import type { Appointment } from '@carecrew/core';
import { bookVisit, cancelVisit, completeVisit, missedVisit, moveVisit } from '@/server/desk-actions';
import { ActionForm, ConfirmButton, Outcome, type ActionResult } from './actions';
import { Dialog } from './dialog';
import { PatientPicker } from './patient-picker';

/** Times are written on the server, so the browser and the server always show the same text. */
export interface BoardVisit {
  id: string;
  name: string;
  phone: string;
  at: string;
  time: string;
  token: number;
  status: Appointment['status'];
  isNew: boolean;
  hasStarted: boolean;
}
export interface BoardDoctor {
  id: string;
  name: string;
  speciality: string;
  visits: BoardVisit[];
  free: { at: string; time: string }[];
}
type Entry = { kind: 'visit'; at: string; visit: BoardVisit } | { kind: 'free'; at: string; times: BoardDoctor['free'] };

/** Visits in time order, with the free times between them grouped together. */
function entriesOf({ visits, free }: BoardDoctor): Entry[] {
  const all = [...visits.map((visit) => ({ at: visit.at, visit, slot: undefined })), ...free.map((slot) => ({ at: slot.at, visit: undefined, slot }))].sort((a, b) => (a.at < b.at ? -1 : 1));
  const entries: Entry[] = [];
  for (const { at, visit, slot } of all) {
    const last = entries.at(-1);
    if (visit) entries.push({ kind: 'visit', at, visit });
    else if (last?.kind === 'free') last.times.push(slot);
    else entries.push({ kind: 'free', at, times: [slot] });
  }
  return entries;
}

export function CalendarBoard({ doctors, isToday, canManage, canFinish }: { doctors: BoardDoctor[]; isToday: boolean; canManage: boolean; canFinish: boolean }) {
  const t = useTranslations('calendar');
  const [moving, setMoving] = useState<{ id: string; name: string; byDragging: boolean }>();
  const [booking, setBooking] = useState<{ doctorId: string; at: string; title: string }>();
  const [target, setTarget] = useState<string>();
  const [result, setResult] = useState<ActionResult>();
  const [isPending, startTransition] = useTransition();

  const move = (doctorId: string, at: string) => {
    setTarget(undefined);
    if (!moving) return;
    startTransition(async () => {
      const next = await moveVisit(moving.id, doctorId, at);
      setResult(next);
      if (next.ok) setMoving(undefined);
    });
  };

  return (
    <>
      <Outcome result={result} />
      <div className={`mt-3 grid items-start gap-4 md:grid-cols-2 lg:auto-cols-[minmax(16rem,1fr)] lg:grid-flow-col lg:grid-cols-none lg:overflow-x-auto lg:pb-2 ${moving ? 'pb-24' : ''}`}>
        {doctors.map((doctor) => {
          const next = isToday ? doctor.visits.find((visit) => visit.status === 'booked') : undefined;
          const waiting = doctor.visits.filter((visit) => visit.status === 'booked').length;
          return (
            <section key={doctor.id} aria-label={doctor.name} className="card p-4!">
              <h2 className="text-lg font-semibold">{doctor.name}</h2>
              <p className="text-muted text-sm">
                {doctor.speciality} · {t('booked', { count: waiting })}
              </p>
              {next && (
                <p className="bg-background mt-3 flex items-center gap-3 rounded-xl px-3 py-2">
                  <span className="text-primary font-serif text-3xl font-semibold">{next.token}</span>
                  <span className="min-w-0 text-sm">
                    <span className="text-muted block">{t('nextToken')}</span>
                    <span className="block truncate font-medium">{next.name}</span>
                  </span>
                </p>
              )}
              <ol className="mt-3 space-y-2">
                {doctor.visits.length + doctor.free.length === 0 && <li className="text-muted py-6 text-center text-sm">{t('noTimes')}</li>}
                {entriesOf(doctor).map((entry) =>
                  entry.kind === 'visit' ? (
                    <li
                      key={entry.visit.id}
                      draggable={canManage && entry.visit.status === 'booked' && !isPending}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', entry.visit.id);
                        setMoving({ id: entry.visit.id, name: entry.visit.name, byDragging: true });
                      }}
                      onDragEnd={(event) => event.dataTransfer.dropEffect === 'none' && setMoving(undefined)}
                      className={`border-border rounded-xl border border-l-4 p-3 ${entry.visit.status === 'booked' ? `border-l-primary ${canManage ? 'cursor-grab' : ''}` : entry.visit.status === 'completed' ? 'border-l-success' : 'border-l-warning'} ${moving?.id === entry.visit.id ? 'opacity-50' : ''}`}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <p className="font-medium">{entry.visit.name}</p>
                        <p className="text-sm font-medium">{entry.visit.time}</p>
                      </div>
                      <p className="text-muted text-sm">
                        {entry.visit.phone} · {t('token', { token: entry.visit.token })} · {t(entry.visit.status === 'booked' ? (entry.visit.isNew ? 'newPatient' : 'followUp') : entry.visit.status)}
                      </p>
                      {entry.visit.status === 'booked' && (canManage || (canFinish && entry.visit.hasStarted)) && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {canFinish && entry.visit.hasStarted && (
                            <>
                              <button type="button" className="button-primary" disabled={isPending} onClick={() => startTransition(async () => setResult(await completeVisit(entry.visit.id)))}>
                                {t('done')}
                              </button>
                              <button type="button" className="button-quiet" disabled={isPending} onClick={() => startTransition(async () => setResult(await missedVisit(entry.visit.id)))}>
                                {t('missed')}
                              </button>
                            </>
                          )}
                          {canManage && (
                            <>
                              <button type="button" className="button-quiet" aria-pressed={moving?.id === entry.visit.id} disabled={isPending} onClick={() => setMoving(moving?.id === entry.visit.id ? undefined : { id: entry.visit.id, name: entry.visit.name, byDragging: false })}>
                                {t('move')}
                              </button>
                              <ConfirmButton label={t('cancel')} question={t('cancelSure')} confirm={t('cancelYes')} run={cancelVisit.bind(null, entry.visit.id)} onResult={setResult} />
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  ) : (
                    <li key={entry.at}>
                      <ul className="grid grid-cols-3 gap-1.5">
                        {entry.times.map(({ at, time }) => {
                          const key = `${doctor.id} ${at}`;
                          return (
                            <li key={at}>
                              <button
                                type="button"
                                disabled={!canManage || isPending}
                                aria-label={t(moving ? 'moveTo' : 'bookAt', { time, doctor: doctor.name })}
                                onClick={() => (moving ? move(doctor.id, at) : setBooking({ doctorId: doctor.id, at, title: t('bookAt', { time, doctor: doctor.name }) }))}
                                onDragOver={(event) => {
                                  event.preventDefault();
                                  setTarget(key);
                                }}
                                onDragLeave={() => setTarget(undefined)}
                                onDrop={(event) => {
                                  event.preventDefault();
                                  move(doctor.id, at);
                                }}
                                className={`min-h-11 w-full rounded-lg border border-dashed text-sm whitespace-nowrap ${target === key ? 'border-primary bg-primary text-on-primary' : moving ? 'border-primary text-text' : 'border-border text-muted enabled:hover:border-primary enabled:hover:text-text'}`}
                              >
                                {time}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  ),
                )}
              </ol>
            </section>
          );
        })}
      </div>
      {/* Hidden while dragging, because it could cover the time someone wants to drop on. */}
      {moving && !moving.byDragging && (
        <div role="status" className="border-border bg-surface fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-2xl border p-3 pl-5 shadow-lg">
          <p className="min-w-0 flex-1 text-sm">{t('moving', { name: moving.name })}</p>
          <button type="button" className="button-quiet" onClick={() => setMoving(undefined)}>
            {t('keep')}
          </button>
        </div>
      )}
      {booking && (
        <Dialog title={booking.title} onClose={() => setBooking(undefined)}>
          <ActionForm
            submit={t('book')}
            run={async (form) => {
              const next = await bookVisit(booking.doctorId, booking.at, form);
              if (next.ok) {
                setBooking(undefined);
                setResult(next);
              }
              return next;
            }}
          >
            <PatientPicker />
          </ActionForm>
        </Dialog>
      )}
    </>
  );
}
