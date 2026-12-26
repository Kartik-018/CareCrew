import {
  AGENT_IDS,
  ALWAYS_ON,
  DAY_MS,
  istDayAt,
  type AgentId,
  type Clinic,
  type Doctor,
  type Entities,
  type Language,
  type MessageRates,
  type Role,
} from '@carecrew/core';
import { isTemplateName, templateProblem, TEMPLATES, type TemplateName, type TemplateSyncResult } from '@carecrew/agents';
import { ConflictError } from '@carecrew/store';
import { Desk, OfficeProblem } from './desk';
import { crewStep, type CrewStep } from './office';

type AgentSetting = Entities['agentSettings'];
type Knowledge = Entities['knowledge'];
type Template = Entities['templates'];
type Staff = Entities['staff'];

export type AgentChoices = Pick<AgentSetting, 'enabled' | 'autonomy' | 'tone' | 'hours' | 'languages'>;
export interface AgentCard extends AgentChoices {
  agent: AgentId;
  isAlwaysOn: boolean;
  templates: TemplateName[];
  recent: CrewStep[];
  /** In the last 7 days. */
  runs: number;
  stopped: number;
  failed: number;
}
export type KnowledgeInput = Pick<Knowledge, 'kind' | 'title' | 'body' | 'pricePaise'>;
export type DoctorInput = Pick<Doctor, 'name' | 'speciality' | 'consultMinutes' | 'feePaise' | 'sessions' | 'leaveDays' | 'active'>;
export type StaffInput = Pick<Staff, 'name' | 'email' | 'role' | 'doctorId' | 'onDuty' | 'active'>;
export type ClinicInput = Pick<Clinic, 'name' | 'city' | 'address' | 'phone' | 'emergencyNumbers' | 'hours' | 'reviewLink'>;
export interface TemplateRow {
  id: string;
  name: TemplateName;
  agent: AgentId;
  language: Language;
  /** What {{1}}, {{2}} and so on stand for. */
  values: readonly TemplateValue[];
  body: string;
  approval: Template['approval'];
  category: Template['category'];
  proposed?: Template['proposed'];
}
export type TemplateValue = (typeof TEMPLATES)[TemplateName]['values'][number];
/** What a new clinic still has to fill in. */
export type SetupStep = 'clinic' | 'doctors' | 'knowledge' | 'staff' | 'agents' | 'consent';

const RECENT_DAYS = 7;
const RECENT_STEPS = 5;
const MAX_RESULTS = 200;
/** The Supervisor has no runs of its own. Its decision is saved with the message it checked. */
const CHECKED: readonly string[] = ['send', 'needs_approval', 'block'];
const DEFAULTS: AgentChoices = { enabled: true, autonomy: 'auto_safe', tone: 'warm' };

/** How the clinic and its agents are set up. */
export class SetupDesk extends Desk {
  async agents(): Promise<AgentCard[]> {
    await this.require('agents.manage', 'agentSettings');
    const since = new Date(this.clock.now().getTime() - RECENT_DAYS * DAY_MS).toISOString();
    const [settings, runs, latest] = await Promise.all([
      this.store.agentSettings.list(),
      this.store.agentRuns.list({ from: { createdAt: since } }),
      Promise.all(AGENT_IDS.map((agent) => this.store.agentRuns.list({ ...(agent === 'supervisor' ? { oneOf: { decision: CHECKED } } : { where: { agent } }), descending: true, limit: RECENT_STEPS }))),
    ]);
    return AGENT_IDS.map((agent, index) => {
      const saved = settings.find((setting) => setting.agent === agent) ?? DEFAULTS;
      const recent = runs.filter((run) => (agent === 'supervisor' ? CHECKED.includes(run.decision) : run.agent === agent));
      return {
        agent,
        isAlwaysOn: ALWAYS_ON.includes(agent),
        enabled: saved.enabled,
        autonomy: saved.autonomy,
        tone: saved.tone,
        hours: saved.hours,
        languages: saved.languages,
        templates: (Object.keys(TEMPLATES) as TemplateName[]).filter((name) => TEMPLATES[name].agent === agent),
        recent: (latest[index] ?? []).map(crewStep),
        runs: recent.length,
        stopped: recent.filter((run) => run.decision === 'block').length,
        failed: recent.filter((run) => run.decision.startsWith('failed')).length,
      };
    });
  }

  async saveAgent(agent: AgentId, choices: AgentChoices): Promise<void> {
    await this.require('agents.manage', 'agentSettings', agent);
    if (ALWAYS_ON.includes(agent)) {
      await this.audit('denied', 'agentSettings', agent, undefined, 'Safety and Supervisor cannot be changed');
      throw new OfficeProblem('always_on');
    }
    const { enabled, autonomy, tone, hours, languages } = choices;
    if (hours && hours.start >= hours.end) throw new OfficeProblem('invalid');
    const changes = { enabled, autonomy, tone, hours, languages, updatedAt: this.now() };
    const [saved] = await this.store.agentSettings.list({ where: { agent }, limit: 1 });
    if (saved) await this.store.agentSettings.update(saved.id, changes);
    else await this.store.agentSettings.insert({ ...this.stamp(), agent, ...changes });
    await this.audit('update', 'agentSettings', agent, undefined, `${enabled ? 'On' : 'Off'}, ${autonomy.replaceAll('_', ' ')}`);
  }

  /** The switch on the agent's card. */
  async switchAgent(agent: AgentId, enabled: boolean): Promise<void> {
    const [saved] = await this.store.agentSettings.list({ where: { agent }, limit: 1 });
    await this.saveAgent(agent, { ...(saved ?? DEFAULTS), enabled });
  }

  async knowledge(): Promise<Knowledge[]> {
    await this.require('knowledge.manage', 'knowledge');
    return (await this.store.knowledge.list({ orderBy: 'title' })).slice(0, MAX_RESULTS);
  }

  async saveKnowledge(input: KnowledgeInput, id?: string): Promise<void> {
    await this.require('knowledge.manage', 'knowledge', id);
    const entry = { kind: input.kind, title: this.textOf(input.title), body: this.textOf(input.body), pricePaise: input.pricePaise };
    if (id === undefined) await this.store.knowledge.insert({ ...this.stamp(), ...entry });
    else if (await this.store.knowledge.get(id)) await this.store.knowledge.update(id, { ...entry, updatedAt: this.now() });
    else throw new OfficeProblem('handled');
    await this.audit(id === undefined ? 'create' : 'update', 'knowledge', id, undefined, entry.title);
  }

  async deleteKnowledge(id: string): Promise<void> {
    await this.require('knowledge.manage', 'knowledge', id);
    const entry = await this.store.knowledge.get(id);
    if (!entry) throw new OfficeProblem('handled');
    await this.store.knowledge.delete(id);
    await this.audit('delete', 'knowledge', id, undefined, entry.title);
  }

  async templates(): Promise<TemplateRow[]> {
    await this.require('knowledge.manage', 'templates');
    const names = Object.keys(TEMPLATES);
    const rows = (await this.store.templates.list()).flatMap(({ id, name, language, body, approval, category, proposed }) =>
      isTemplateName(name) ? [{ id, name, agent: TEMPLATES[name].agent, values: TEMPLATES[name].values, language, body, approval, category, proposed }] : [],
    );
    return rows.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
  }

  /** Sends new wording for approval. The old wording stays in use until WhatsApp approves the new one. */
  async proposeTemplate(id: string, body: string): Promise<void> {
    await this.require('knowledge.manage', 'templates', id);
    const template = await this.store.templates.get(id);
    if (!template || !isTemplateName(template.name)) throw new OfficeProblem('handled');
    const problem = templateProblem(template.name, body);
    if (problem) throw new OfficeProblem(`template_${problem}`);
    await this.store.templates.update(id, { proposed: { body: body.trim(), status: 'pending', submittedAt: this.now() }, updatedAt: this.now() });
    await this.audit('update', 'templates', id, undefined, `New wording for ${template.name} (${template.language})`);
    // If WhatsApp does not answer now, the daily check sends it.
    await this.templateSync?.submit(this.staff.clinicId, 'proposed');
  }

  /** Sends all wording that WhatsApp does not have yet, and reads its decisions. */
  async syncTemplates(): Promise<TemplateSyncResult> {
    await this.require('knowledge.manage', 'templates');
    if (!this.templateSync) throw new OfficeProblem('handled');
    const { submitted, refused, isBusy } = await this.templateSync.submit(this.staff.clinicId, 'all');
    const changed = isBusy ? 0 : await this.templateSync.refresh(this.staff.clinicId);
    await this.audit('update', 'templates', undefined, undefined, `Checked with WhatsApp: ${submitted} sent, ${refused} refused, ${changed} changed`);
    if (isBusy) throw new OfficeProblem('whatsapp_unavailable');
    return { submitted, refused, isBusy };
  }

  /** Until WhatsApp is connected, the demo screen plays WhatsApp's part. */
  async decideTemplate(id: string, isApproved: boolean): Promise<void> {
    await this.require('knowledge.manage', 'templates', id);
    const template = await this.store.templates.get(id);
    if (template?.proposed?.status !== 'pending' || this.templateSync) throw new OfficeProblem('handled');
    const changes = isApproved ? { body: template.proposed.body, approval: 'approved' as const, proposed: undefined } : { proposed: { ...template.proposed, status: 'rejected' as const } };
    await this.store.templates.update(id, { ...changes, updatedAt: this.now() });
    await this.audit('update', 'templates', id, undefined, isApproved ? 'Wording approved' : 'Wording rejected');
  }

  async dropProposal(id: string): Promise<void> {
    await this.require('knowledge.manage', 'templates', id);
    if (!(await this.store.templates.get(id))?.proposed) throw new OfficeProblem('handled');
    await this.store.templates.update(id, { proposed: undefined, updatedAt: this.now() });
    await this.audit('update', 'templates', id, undefined, 'New wording withdrawn');
  }

  async clinic(): Promise<Clinic> {
    const [clinic] = await this.store.clinics.list({ limit: 1 });
    if (!clinic) throw new Error('This clinic is not set up');
    return clinic;
  }

  async saveClinic(input: ClinicInput): Promise<void> {
    await this.require('clinic.manage', 'clinics');
    const clinic = await this.clinic();
    if (input.hours.some((day) => day.open >= day.close)) throw new OfficeProblem('invalid');
    const { name, city, address, phone, emergencyNumbers, hours, reviewLink } = input;
    await this.store.clinics.update(clinic.id, { name: this.textOf(name), city, address, phone, emergencyNumbers, hours, reviewLink, updatedAt: this.now() });
    await this.audit('update', 'clinics', clinic.id, undefined, 'Clinic details');
  }

  async saveRates(rates: MessageRates): Promise<void> {
    await this.require('clinic.manage', 'clinics');
    const clinic = await this.clinic();
    await this.store.clinics.update(clinic.id, { rates, updatedAt: this.now() });
    await this.audit('update', 'clinics', clinic.id, undefined, 'WhatsApp rates');
  }

  async doctors(): Promise<Doctor[]> {
    await this.require('clinic.manage', 'doctors');
    return this.store.doctors.list({ orderBy: 'name' });
  }

  /** Saves a doctor. Returns how many booked visits now fall on a day off, so staff can move them. */
  async saveDoctor(input: DoctorInput, id?: string): Promise<{ visitsOnLeave: number }> {
    await this.require('clinic.manage', 'doctors', id);
    const { name, speciality, consultMinutes, feePaise, sessions, leaveDays, active } = input;
    for (const [index, session] of sessions.entries()) {
      const overlaps = sessions.some((other, at) => at !== index && other.weekday === session.weekday && other.hours.start < session.hours.end && session.hours.start < other.hours.end);
      if (overlaps) throw new OfficeProblem('sessions_overlap');
      if (session.hours.start >= session.hours.end) throw new OfficeProblem('invalid');
    }
    const fields = { name: this.textOf(name), speciality: this.textOf(speciality), consultMinutes, feePaise, sessions, leaveDays: [...new Set(leaveDays)].sort(), active };
    if (id === undefined) {
      const doctor = await this.store.doctors.insert({ ...this.stamp(), ...fields });
      await this.audit('create', 'doctors', doctor.id, undefined, fields.name);
      return { visitsOnLeave: 0 };
    }
    if (!(await this.store.doctors.get(id))) throw new OfficeProblem('handled');
    const visits = await this.store.appointments.list({ where: { doctorId: id, status: 'booked' }, from: { startsAt: this.now() } });
    if (!active && visits.length > 0) throw new OfficeProblem('has_visits');
    await this.store.doctors.update(id, { ...fields, updatedAt: this.now() });
    await this.audit('update', 'doctors', id, undefined, fields.name);
    const isOnLeave = (startsAt: string) =>
      fields.leaveDays.some((day) => {
        const [year, month, date] = day.split('-').map(Number) as [number, number, number];
        const start = istDayAt(new Date(Date.UTC(year, month - 1, date, 6)), 0).getTime();
        const time = Date.parse(startsAt);
        return time >= start && time < start + DAY_MS;
      });
    return { visitsOnLeave: visits.filter((visit) => isOnLeave(visit.startsAt)).length };
  }

  async staffList(): Promise<Staff[]> {
    await this.require('staff.manage', 'staff');
    return this.store.staff.list({ orderBy: 'name' });
  }

  /** Returns the person's id. `isFree` says whether nobody else signs in with an address, at any clinic. */
  async saveStaff(input: StaffInput, id?: string, isFree: (email: string) => Promise<boolean> = () => Promise.resolve(true)): Promise<string> {
    await this.require('staff.manage', 'staff', id);
    const { name, email, role, doctorId, onDuty, active } = input;
    // A doctor's account must point at their calendar, or they would see no patients.
    if (role === 'doctor' && !(doctorId && (await this.store.doctors.get(doctorId)))) throw new OfficeProblem('invalid');
    const fields = { name: this.textOf(name), email: email.trim().toLowerCase(), role, doctorId: role === 'doctor' ? doctorId : undefined, onDuty, active };
    if (id !== undefined && !(role === 'admin' && active)) {
      const admins = await this.store.staff.list({ where: { role: 'admin', active: true } });
      if (admins.length === 1 && admins[0]?.id === id) throw new OfficeProblem('last_admin');
    }
    if (!(await isFree(fields.email))) throw new OfficeProblem('email_exists');
    const stamp = this.stamp();
    try {
      if (id === undefined) await this.store.staff.insert({ ...stamp, ...fields });
      else if (await this.store.staff.get(id)) await this.store.staff.update(id, { ...fields, updatedAt: this.now() });
      else throw new OfficeProblem('handled');
    } catch (error) {
      if (error instanceof ConflictError) throw new OfficeProblem('email_exists');
      throw error;
    }
    await this.audit(id === undefined ? 'create' : 'update', 'staff', id ?? stamp.id, undefined, `${role}, ${active ? 'active' : 'not active'}`);
    return id ?? stamp.id;
  }

  /** Which parts of the set-up are filled in. */
  async progress(): Promise<Record<SetupStep, boolean>> {
    const [clinic, doctors, knowledge, staff, settings] = await Promise.all([this.clinic(), this.store.doctors.list(), this.store.knowledge.list(), this.store.staff.list(), this.store.agentSettings.list()]);
    const roles = new Set<Role>(staff.filter((person) => person.active).map((person) => person.role));
    return {
      clinic: clinic.address.trim() !== '' && clinic.hours.length > 0,
      doctors: doctors.some((doctor) => doctor.active && doctor.sessions.length > 0),
      knowledge: knowledge.length > 0,
      staff: roles.has('receptionist') && (roles.has('doctor') || roles.has('nurse')),
      agents: settings.length > 0,
      consent: Object.values(clinic.consentTexts).every((text) => Object.values(text).every((line) => line.trim() !== '')),
    };
  }
}
