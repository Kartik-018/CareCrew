'use server';

import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { AGENT_IDS, phoneInput, ROLES } from '@carecrew/core';
import { LogDesk, PrivacyDesk, SetupDesk } from '@carecrew/office';
import { at, explain, rupees, text, type DeskResult } from './changes';
import { getRuntime } from './runtime';
import { currentStaff, getDesk } from './staff';

const agentId = z.enum(AGENT_IDS);
const clock = z.string().regex(/^\d{2}:\d{2}$/);
const isOn = (form: FormData, name: string) => form.get(name) === 'on';
/** Lists that a small editor on the page keeps in one hidden field. */
function listFrom<T>(form: FormData, name: string, item: z.ZodType<T>): T[] {
  return z.array(item).parse(JSON.parse(text(form, name) ?? '[]'));
}
const weekHours = z.object({ weekday: z.number().int().min(0).max(6), start: clock, end: clock });

export async function switchAgent(agent: string, enabled: boolean): Promise<DeskResult> {
  return at(SetupDesk, (desk) => desk.switchAgent(agentId.parse(agent), enabled));
}
export async function saveAgent(agent: string, form: FormData): Promise<DeskResult> {
  return at(SetupDesk, (desk) => {
    const languages = z.array(z.enum(['en', 'hi', 'hinglish'])).min(1).parse(form.getAll('languages'));
    return desk.saveAgent(agentId.parse(agent), {
      enabled: isOn(form, 'enabled'),
      autonomy: z.enum(['draft_only', 'auto_safe', 'full_auto']).parse(form.get('autonomy')),
      tone: z.enum(['warm', 'formal']).parse(form.get('tone')),
      hours: form.get('when') === 'hours' ? { start: clock.parse(form.get('start')), end: clock.parse(form.get('end')) } : undefined,
      languages: languages.length === 3 ? undefined : languages,
    });
  });
}

export async function saveKnowledge(id: string | undefined, form: FormData): Promise<DeskResult> {
  return at(SetupDesk, (desk) =>
    desk.saveKnowledge(
      {
        kind: z.enum(['service', 'package', 'insurance', 'preparation', 'faq', 'policy']).parse(form.get('kind')),
        title: text(form, 'title') ?? '',
        body: text(form, 'body') ?? '',
        pricePaise: rupees.optional().parse(text(form, 'price')),
      },
      id,
    ),
  );
}
export async function deleteKnowledge(id: string): Promise<DeskResult> {
  return at(SetupDesk, (desk) => desk.deleteKnowledge(id));
}

export async function proposeTemplate(id: string, body: string): Promise<DeskResult> {
  return at(SetupDesk, (desk) => desk.proposeTemplate(id, body));
}
/** Plays WhatsApp's part while the app has no real connection. */
export async function syncTemplates(): Promise<DeskResult> {
  const t = await getTranslations('templates');
  let message: string | undefined;
  const result = await at(SetupDesk, async (desk) => {
    const { submitted, refused } = await desk.syncTemplates();
    message = t('synced', { submitted, refused });
  });
  return { ...result, message };
}
export async function decideTemplate(id: string, isApproved: boolean): Promise<DeskResult> {
  const { env } = await getRuntime();
  if (env.CHANNEL_PROVIDER !== 'simulated') return { ok: false };
  return at(SetupDesk, (desk) => desk.decideTemplate(id, isApproved));
}
export async function dropProposal(id: string): Promise<DeskResult> {
  return at(SetupDesk, (desk) => desk.dropProposal(id));
}

export async function saveClinic(form: FormData): Promise<DeskResult> {
  return at(SetupDesk, (desk) =>
    desk.saveClinic({
      name: text(form, 'name') ?? '',
      city: text(form, 'city') ?? '',
      address: text(form, 'address') ?? '',
      phone: phoneInput.parse(text(form, 'phone')),
      emergencyNumbers: { emergency: text(form, 'emergency'), ambulance: text(form, 'ambulance') },
      hours: listFrom(form, 'hours', weekHours).map(({ weekday, start, end }) => ({ weekday, open: start, close: end })),
      reviewLink: z.url({ protocol: /^https$/ }).optional().parse(text(form, 'reviewLink')),
    }),
  );
}
export async function saveRates(form: FormData): Promise<DeskResult> {
  return at(SetupDesk, (desk) => {
    const paise = z.coerce.number().nonnegative().max(100).transform((value) => Math.round(value * 10_000) / 100);
    return desk.saveRates({
      template: paise.parse(text(form, 'template')),
      marketing: paise.parse(text(form, 'marketing')),
      reply: paise.parse(text(form, 'reply')),
      freeReplies: z.coerce.number().int().nonnegative().parse(text(form, 'freeReplies')),
    });
  });
}

export async function saveDoctor(id: string | undefined, form: FormData): Promise<DeskResult> {
  let visitsOnLeave = 0;
  const result = await at(SetupDesk, async (desk) => {
    ({ visitsOnLeave } = await desk.saveDoctor(
      {
        name: text(form, 'name') ?? '',
        speciality: text(form, 'speciality') ?? '',
        consultMinutes: z.coerce.number().int().min(5).max(120).parse(text(form, 'minutes')),
        feePaise: rupees.parse(text(form, 'fee')),
        sessions: listFrom(form, 'sessions', weekHours).map(({ weekday, start, end }) => ({ weekday, hours: { start, end }, breaks: [] })),
        leaveDays: listFrom(form, 'leaveDays', z.iso.date()),
        active: isOn(form, 'active'),
      },
      id,
    ));
  });
  if (!result.ok || visitsOnLeave === 0) return result;
  return { ...result, message: (await getTranslations('settings'))('visitsOnLeave', { count: visitsOnLeave }) };
}

/** Someone new, or with a new address, gets a link to choose a password. */
export async function saveStaff(id: string | undefined, form: FormData): Promise<DeskResult> {
  const [{ auth }, { clinicId }] = await Promise.all([getRuntime(), currentStaff()]);
  const email = text(form, 'email');
  let invitation: DeskResult | undefined;
  const result = await at(SetupDesk, async (desk) => {
    const staffId = await desk.saveStaff(
      {
        name: text(form, 'name') ?? '',
        email: z.email().parse(email),
        role: z.enum(ROLES).parse(form.get('role')),
        doctorId: text(form, 'doctorId'),
        onDuty: isOn(form, 'onDuty'),
        active: isOn(form, 'active'),
      },
      id,
      (address) => auth.isEmailFree(address, id),
    );
    const needsLink = id === undefined ? isOn(form, 'active') : (await auth.staffChanged(clinicId, id)).needsLink;
    if (needsLink) invitation = await invited(clinicId, staffId, email ?? '');
  });
  return result.ok && invitation ? invitation : result;
}

async function invited(clinicId: string, staffId: string, email: string): Promise<DeskResult> {
  const [{ auth }, t] = await Promise.all([getRuntime(), getTranslations('settings')]);
  const { link } = await auth.invite(clinicId, staffId);
  return { ok: true, message: link ? t('invitedByHand') : t('invited', { email }), link };
}

/** Sends the link again, for example when it has ended. */
export async function inviteStaff(staffId: string): Promise<DeskResult> {
  let invitation: DeskResult | undefined;
  const result = await at(SetupDesk, async (desk) => {
    const person = (await desk.staffList()).find((item) => item.id === staffId && item.active);
    if (person) invitation = await invited(person.clinicId, person.id, person.email);
  });
  return result.ok ? (invitation ?? { ok: false, problem: 'handled' }) : result;
}

export async function resetDemo(): Promise<DeskResult> {
  const desk = await getDesk(PrivacyDesk);
  if (!desk.allows('privacy.manage')) return { ok: false };
  return explain(async () => (await getRuntime()).resetDemo());
}

export async function askPrivacy(patientId: string, form: FormData): Promise<DeskResult> {
  return at(PrivacyDesk, (desk) => desk.addRequest(patientId, z.enum(['export', 'erase', 'correct']).parse(form.get('kind')), text(form, 'note')));
}
export async function closeRequest(requestId: string, isDone: boolean, outcome: string): Promise<DeskResult> {
  return at(PrivacyDesk, (desk) => desk.closeRequest(requestId, isDone, outcome));
}
export async function holdRecord(requestId: string, form: FormData): Promise<DeskResult> {
  return at(PrivacyDesk, (desk) => desk.holdUntil(requestId, z.iso.date().parse(text(form, 'until')), text(form, 'reason') ?? ''));
}
export async function eraseRecord(requestId: string): Promise<DeskResult> {
  return at(PrivacyDesk, (desk) => desk.erase(requestId));
}
export async function saveRetention(form: FormData): Promise<DeskResult> {
  return at(PrivacyDesk, (desk) => desk.saveRetention(z.coerce.number().int().parse(text(form, 'days'))));
}
export async function saveConsentTexts(form: FormData): Promise<DeskResult> {
  const line = (name: string) => z.string().max(1_000).parse(text(form, name));
  const texts = (purpose: string) => ({ en: line(`${purpose}.en`), hi: line(`${purpose}.hi`), hinglish: line(`${purpose}.hinglish`) });
  return at(PrivacyDesk, (desk) => desk.saveConsentTexts({ care: texts('care'), marketing: texts('marketing'), guardian: texts('guardian') }));
}

export async function retryJob(jobId: string): Promise<DeskResult> {
  return at(LogDesk, (desk) => desk.retry(jobId));
}
export async function dismissJob(jobId: string): Promise<DeskResult> {
  return at(LogDesk, (desk) => desk.dismiss(jobId));
}
