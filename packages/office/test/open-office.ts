import { Pipeline } from '@carecrew/agents';
import { SimulatedWhatsAppChannel } from '@carecrew/channels';
import { fixedClock, fromIst, type Role } from '@carecrew/core';
import { DEMO_CLINIC_ID, demoPhone, seedDemo } from '@carecrew/demo';
import { MockLlmProvider } from '@carecrew/llm';
import { MockSmsSender } from '@carecrew/notify';
import { Cipher } from '@carecrew/security';
import { InMemoryStore } from '@carecrew/store';
import { DemoPayments, Office, PublicLinks, type DeskOptions } from '../src/index';

/** The demo clinic on Friday 25 December 2026 at 3 pm, seen by any role. */
export async function openOffice() {
  const store = new InMemoryStore();
  const clock = fixedClock(fromIst(2026, 12, 25, 15));
  const channel = new SimulatedWhatsAppChannel();
  const errors: unknown[] = [];
  const services = { store, clock, channel, sms: new MockSmsSender(), llm: new MockLlmProvider(), cipher: new Cipher(Buffer.alloc(32, 7).toString('base64')), appUrl: 'http://localhost:3000', onError: (error: unknown) => errors.push(error) };
  await seedDemo(services);
  const pipeline = new Pipeline(services);
  const clinic = store.forClinic(DEMO_CLINIC_ID);
  const as = (role: Role, doctorId?: string) =>
    new Office({ store, clock, pipeline, staff: { staffId: `${DEMO_CLINIC_ID}-${role}`, clinicId: DEMO_CLINIC_ID, role, doctorId } });
  let count = 0;
  const say = async (patient: number, text: string) => {
    clock.advanceBy(1000);
    await pipeline.receive({ clinicId: DEMO_CLINIC_ID, from: demoPhone(patient), text, externalId: `t.${++count}` });
  };
  const links = new PublicLinks(services, pipeline, new DemoPayments());
  const desk = <D extends object>(Type: new (options: DeskOptions) => D, role: Role, doctorId?: string) => new Type({ store, clock, pipeline, staff: { staffId: `${DEMO_CLINIC_ID}-${role}`, clinicId: DEMO_CLINIC_ID, role, doctorId } });
  return { clinic, clock, channel, as, say, desk, links, pipeline, services };
}
