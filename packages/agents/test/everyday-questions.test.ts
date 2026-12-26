import { beforeEach, describe, expect, it } from 'vitest';
import { openClinic } from './clinic';

/** What people ask a clinic or a diagnostic centre most, with names that hold a health word. */
let clinic: Awaited<ReturnType<typeof openClinic>>;
beforeEach(async () => {
  clinic = await openClinic();
  const { store, stamp } = clinic;
  const [doctor] = await store.doctors.list({ limit: 1 });
  await store.doctors.insert({ ...doctor!, id: 'd3', name: 'Dr. Imran Sheikh', speciality: 'General Medicine', feePaise: 50_000, sessions: [1, 2, 3, 4, 5, 6].flatMap((weekday) => [{ weekday, hours: { start: '18:00', end: '21:00' }, breaks: [] }, { weekday, hours: { start: '09:00', end: '13:00' }, breaks: [] }]) });
  await store.doctors.insert({ ...doctor!, id: 'd4', name: 'Dr. Ritu Bose', speciality: 'Radiology', leaveDays: ['2026-12-26'] });
  const offers = [['Thyroid test', 40_000], ['Vitamin D test', 90_000], ['Diabetes package', 150_000], ['Full body checkup', 250_000]] as const;
  for (const [title, pricePaise] of offers) await store.knowledge.insert({ ...stamp, id: title, kind: title.endsWith('test') ? 'service' : 'package', title, body: 'Please come between 7 am and 11 am.', pricePaise });
});
const waiting = async () => (await clinic.store.handoffs.list({ where: { status: 'open' } })).map((item) => item.queue);

describe('which doctor', () => {
  it.each(['doctor se milna hai', 'डॉक्टर से मिलना है', 'I want to see a doctor'])('"%s" gets the list, and the answer books a visit', async (question) => {
    const [list] = await clinic.say(question);
    expect(list).toContain('Dr. Imran Sheikh (General Medicine)');
    expect((await clinic.say('General Medicine'))[0]).toMatch(/Dr. Imran Sheikh[\s\S]*1\./);
    expect(await waiting()).toEqual([]);
  });

  it.each([['Radiology', 'Dr. Ritu Bose'], ['Dermatology please', 'Dr. Anika Rao'], ['general doctor ka appointment chahiye', 'Dr. Imran Sheikh'], ['general medicine doctor ka appointment', 'Dr. Imran Sheikh']])('"%s" offers times with %s', async (message, name) => {
    expect((await clinic.say(message))[0]).toContain(name);
    expect(await waiting()).toEqual([]);
  });
});

describe('prices of tests', () => {
  it.each([
    ['thyroid test price', 'Thyroid test (₹400): Please come between 7 am and 11 am.'],
    ['thyroid ka test kitne ka hai, rate?', 'Thyroid test (₹400)'],
    ['Thyroid test', 'Thyroid test (₹400)'],
    ['What is the cost of a vitamin D test?', 'Vitamin D test (₹900)'],
    ['diabetes package ka price', 'Diabetes package (₹1,500)'],
    ['full body check-up price', 'Full body checkup (₹2,500)'],
    ['test ke charges', 'Thyroid test: ₹400\nVitamin D test: ₹900'],
  ])('"%s"', async (question, answer) => {
    const replies = await clinic.say(question);
    expect(replies[0]).toContain(answer);
    expect(await waiting()).toEqual([]);
  });

  it.each(['mera thyroid test high aaya hai', 'is the vitamin D test good for me, price?', 'thyroid test ke baad kya khana chahiye', 'thyroid badh gaya hai, thyroid test price', 'thyroid test normal hai kya', 'koi general medicine bata do', 'mujhe general medicine do', 'diabetes hai, package ka price'])('"%s" still goes to a doctor', async (question) => {
    await clinic.say(question);
    expect(await waiting()).toEqual(['clinical']);
  });
});

describe('timings', () => {
  it.each([
    ['What are the timings of Dr. Sheikh?', 'Dr. Imran Sheikh timings:\nMonday - Saturday: 9:00 am - 1:00 pm, 6:00 pm - 9:00 pm\nSunday: not available'],
    ['skin doctor ki timing', 'Dr. Anika Rao ki timings:\nMonday - Sunday: 5:00 pm - 8:00 pm'],
    ['Is Dr. Bose available tomorrow?', 'Dr. Ritu Bose timings:\nSaturday: not available'],
    ['clinic timings', 'Demo Clinic timings:\nMonday - Sunday: 9:00 am - 8:00 pm'],
  ])('"%s"', async (question, answer) => {
    expect((await clinic.say(question))[0]).toBe(answer);
  });
});

describe('short answers', () => {
  const book = async () => {
    await clinic.say('kal shaam skin doctor ka appointment chahiye');
    return (await clinic.say('1'))[0];
  };

  it('remembers the day while it asks for the doctor', async () => {
    const [list] = await clinic.say('book an appointment for Monday');
    const number = /(\d)\. Dr\. Anika Rao \(Dermatology\)/.exec(list ?? '')?.[1];
    expect((await clinic.say(number ?? ''))[0]).toMatch(/Dr\. Anika Rao is available[\s\S]*1\. Mon, 28 Dec/);
  });

  it.each(['Monday evening', 'monday shaam', 'monday 6 baje'])('searches again when the patient answers the times with "%s"', async (answer) => {
    await clinic.say('dermatologist');
    expect((await clinic.say(answer))[0]).toMatch(/1\. Mon, 28 Dec/);
    expect((await clinic.say('nahi'))[0]).toMatch(/Kaunsa din|kaunsa din|suits you/);
    expect((await clinic.say('kal shaam'))[0]).toMatch(/1\. Sat, 26 Dec/);
    expect((await clinic.say('1'))[0]).toMatch(/Sat, 26 Dec.*(confirm|confirmed)/);
    expect(await waiting()).toEqual([]);
  });

  it.each([['first one', 'Sat, 26 Dec, 5:00 pm'], ['2 wala', 'Sat, 26 Dec, 5:15 pm'], ['doosra', 'Sat, 26 Dec, 5:15 pm'], ['option 3 please', 'Sat, 26 Dec, 5:30 pm'], ['तीसरा', '26 दिस॰, 5:30 pm'], ['kal 5:30 baje', 'Sat, 26 Dec, 5:30 pm']])('understands "%s" as a choice', async (answer, time) => {
    await clinic.say(answer === 'तीसरा' ? 'त्वचा के डॉक्टर से कल मिलना है' : 'skin doctor ka appointment kal');
    expect((await clinic.say(answer))[0]).toContain(time);
    expect(await clinic.store.appointments.list()).toMatchObject([{ status: 'booked' }]);
    expect(await waiting()).toEqual([]);
  });

  it('shows more times, and shows them again after a plain "yes"', async () => {
    await clinic.say('skin doctor ka appointment kal');
    expect((await clinic.say('koi aur time hai kya'))[0]).toMatch(/1\. Sat, 26 Dec, 5:45 pm/);
    expect((await clinic.say('haan'))[0]).toMatch(/1\. Sat, 26 Dec, 5:/);
    expect((await clinic.say('none of these'))[0]).toMatch(/Monday/);
    expect(await clinic.store.appointments.list()).toEqual([]);
    expect(await waiting()).toEqual([]);
  });

  it('reads one word as a department only after asking for the doctor', async () => {
    await clinic.say('appointment chahiye');
    expect((await clinic.say('skin'))[0]).toContain('Dr. Anika Rao');
    expect(await waiting()).toEqual([]);
    const other = await openClinic();
    await other.say('skin');
    expect(await other.store.handoffs.list()).toHaveLength(1);
  });

  it('keeps the day when only a time is named', async () => {
    await clinic.say('skin doctor ka appointment kal');
    expect((await clinic.say('7 pm'))[0]).toMatch(/1\. Sat, 26 Dec, 7:00 pm/);
    expect((await clinic.say('7:15 pm'))[0]).toContain('Sat, 26 Dec, 7:15 pm');
    expect((await clinic.say('actually make it 6 pm'))[0]).toMatch(/1\. Sat, 26 Dec, 6:00 pm/);
    expect((await clinic.say('6 baje'))[0]).toContain('Sat, 26 Dec, 6:00 pm');
    expect((await clinic.store.appointments.list({ where: { status: 'booked' } })).length).toBe(1);
  });

  it('moves a visit when asked in passing', async () => {
    await book();
    expect((await clinic.say('can I change it to monday'))[0]).toMatch(/1\. Mon, 28 Dec/);
    expect((await clinic.say('1'))[0]).toContain('Mon, 28 Dec');
    expect((await clinic.store.appointments.list({ where: { status: 'booked' } })).length).toBe(1);
  });

  it('offers new times when the answer comes too late', async () => {
    await clinic.say('dermatologist');
    clinic.clock.advanceBy(5 * 3_600_000);
    expect((await clinic.say('1'))[0]).toMatch(/^Those times may have changed[\s\S]*1\. Sat, 26 Dec/);
  });

  it('says when the visit is, and does not trouble staff with "ok"', async () => {
    expect((await clinic.say('mera appointment kab hai'))[0]).toContain('nahi mila');
    expect((await clinic.say('haan'))[0]).toContain('Dr. Imran Sheikh (General Medicine)');
    const booked = await book();
    expect(await clinic.say('mera appointment kab hai')).toEqual([booked]);
    expect((await clinic.say('ok'))[0]).toContain('kabhi bhi yahan likhein');
    expect(await waiting()).toEqual([]);
  });

  it('gives an "ok" to the person who wrote last', async () => {
    await book();
    const [conversation] = await clinic.store.conversations.list();
    await clinic.pipeline.sendStaffReply(clinic.clinicId, conversation!.id, 's1', 'Can you come at 5 pm?');
    await clinic.say('ok');
    expect(await waiting()).toEqual(['front_desk']);
  });

  it('reads "yes" after "your report is ready" as a request for the report', async () => {
    await book();
    const fileKey = await clinic.services.store.files.put(clinic.clinicId, new Uint8Array([1]));
    const report = await clinic.store.reports.insert({ ...clinic.stamp, id: 'r1', patientId: (await clinic.store.patients.update((await clinic.patient()).id, { dateOfBirth: '1990-08-15' })).id, title: 'Blood test', status: 'ready', fileKey });
    await clinic.pipeline.outreach.reportReady(clinic.clinicId, report.id);
    expect((await clinic.say('haan'))[0]).toMatch(/6-digit code/);
  });

  it('never cancels when somebody asks about cancelling', async () => {
    await book();
    await clinic.store.knowledge.insert({ ...clinic.stamp, id: 'policy', kind: 'policy', title: 'Cancellation', body: 'Free up to 2 hours before.' });
    expect((await clinic.say('What is your cancellation policy?'))[0]).toBe('Cancellation: Free up to 2 hours before.');
    expect((await clinic.say('cancel karne par paisa katega?'))[0]).toBe('Cancellation: Free up to 2 hours before.');
    expect((await clinic.say('is my appointment cancelled?'))[0]).toContain('confirmed for Sat, 26 Dec');
    expect(await clinic.store.appointments.list()).toMatchObject([{ status: 'booked' }]);
  });

  it.each(['meri report nahi aa rahi', 'doctor nahi aa rahe kya aaj', 'bill nahi aa raha', 'appointment cancel mat karna', 'mera appointment cancel ho gaya kya', 'can I cancel my appointment?', 'main kal nahi aa paunga', 'link nahi aa raha'])('keeps the visit after "%s"', async (message) => {
    await book();
    await clinic.say(message);
    expect(await clinic.store.appointments.list()).toMatchObject([{ status: 'booked' }]);
  });

  it('offers new times to somebody who cannot come, and cancels only after CANCEL', async () => {
    const booked = await book();
    expect(booked).toContain('Sat, 26 Dec');
    expect((await clinic.say('kal nahi aa paunga'))[0]).toMatch(/CANCEL reply karein[\s\S]*1\. Sun, 27 Dec/);
    expect((await clinic.say('1'))[0]).toContain('Sun, 27 Dec');
    expect((await clinic.store.appointments.list({ where: { status: 'booked' } })).length).toBe(1);
    await clinic.say('nahi aa paunga');
    await clinic.say('CANCEL');
    expect(await clinic.store.appointments.list({ where: { status: 'booked' } })).toEqual([]);
    expect(await waiting()).toEqual([]);
  });

  it('changes the visit that the patient means when there are two', async () => {
    await book();
    await clinic.say('dr kulkarni parso');
    await clinic.say('1');
    const booked = async () => (await clinic.store.appointments.list({ where: { status: 'booked' } })).map((visit) => visit.doctorId).sort();
    expect(await booked()).toEqual(['d1', 'd2']);
    expect((await clinic.say('mera appointment kab hai'))[0]).toMatch(/Anika Rao[\s\S]*Kulkarni/);
    expect((await clinic.say('cancel my appointment'))[0]).toMatch(/Anika Rao: Sat, 26 Dec[\s\S]*Kulkarni: Sun, 27 Dec/);
    expect((await clinic.say('appointment time badalna hai'))[0]).toMatch(/ek se zyada/);
    expect(await booked()).toEqual(['d1', 'd2']);
    expect((await clinic.say('cancel dr kulkarni'))[0]).toContain('Kulkarni');
    expect(await booked()).toEqual(['d1']);
    await clinic.say('dr kulkarni parso');
    await clinic.say('1');
    expect((await clinic.say('parso nahi aa paunga'))[0]).toContain('Kulkarni');
    expect(await waiting()).toEqual([]);
  });

  it('never asks somebody who has paid to pay again', async () => {
    await book();
    const patientId = (await clinic.patient()).id;
    expect((await clinic.say('payment kar diya hai'))[0]).toContain('baaki nahi');
    await clinic.store.invoices.insert({ ...clinic.stamp, id: 'i1', patientId, description: 'Consultation', amountPaise: 60_000, status: 'due', dueAt: '2026-12-25T00:00:00.000Z', claimStatus: 'none' });
    expect((await clinic.say('bill kitna hai'))[0]).toContain('₹600');
    expect((await clinic.say('payment kar diya hai')).join()).not.toContain('/pay/');
    expect(await clinic.store.handoffs.list()).toMatchObject([{ queue: 'front_desk', blockedReason: expect.stringContaining('have paid') as string }]);
  });

  it.each([['link open nahi ho raha', 'does not work'], ['receipt nahi mili', 'receipt'], ['500 ka bill 700 kaise ho gaya', 'question about a bill']])('gives "%s" to staff with a reason', async (message, reason) => {
    await clinic.say(message);
    expect(await clinic.store.handoffs.list()).toMatchObject([{ queue: 'front_desk', blockedReason: expect.stringContaining(reason) as string }]);
  });

  it('tells somebody it did not understand what to do in an emergency', async () => {
    expect((await clinic.say('nana ji ka rang bilkul safed pad gaya hai'))[0]).toContain('112');
    expect(await waiting()).toEqual(['front_desk']);
  });

  it.each([['👍', /kabhi bhi yahan likhein|any time you need us/], ['🙏🏽', /welcome|swagat/], ['👋', /Hello|Namaste/], ['hmm', /kabhi bhi yahan likhein|any time you need us/], ['koi hai', /Namaste/]])('answers "%s" without troubling staff', async (message, answer) => {
    expect((await clinic.say(message))[0]).toMatch(answer);
    expect(await waiting()).toEqual([]);
  });

  it('gives a crying face to a person', async () => {
    await clinic.say('😭');
    expect(await waiting()).toEqual(['front_desk']);
  });

  it('says how to pay only when the clinic has written about it', async () => {
    await clinic.say('google pay chalega?');
    expect(await waiting()).toEqual(['front_desk']);
    await clinic.store.knowledge.insert({ ...clinic.stamp, id: 'pay', kind: 'faq', title: 'Payment', body: 'UPI, card or cash.' });
    for (const question of ['do you accept card', 'UPI se payment kar sakte hain?', 'payment options']) expect((await clinic.say(question))[0]).toBe('Payment: UPI, card or cash.');
  });

  it('changes the language when asked', async () => {
    await clinic.say('Hello, I need some help');
    expect((await clinic.say('please speak in hindi'))[0]).toContain('नमस्ते');
    expect((await clinic.patient()).language).toBe('hi');
  });

  it('gives a wish to talk to a person to staff, with the reason', async () => {
    await clinic.say('can I talk to someone');
    expect(await clinic.store.handoffs.list()).toMatchObject([{ queue: 'front_desk', blockedReason: expect.stringContaining('talk to a person') as string }]);
  });

  describe('a visit for a test', () => {
    const reasons = async () => (await clinic.store.handoffs.list({ where: { status: 'open' } })).map((item) => item.blockedReason);

    it.each(['full body checkup book karna hai', 'full body checkup karwana hai kal', 'I want to book a full body checkup'])('"%s" gets the clinic\'s own words, and staff agree a time', async (message) => {
      const [reply] = await clinic.say(message);
      expect(reply).toContain('Full body checkup (₹2,500): Please come between 7 am and 11 am.');
      expect(reply).toMatch(/team/);
      expect(reply).not.toContain('Dr.');
      expect(await reasons()).toEqual([expect.stringContaining('book a test')]);
    });

    it.each(['ecg ke liye appointment chahiye', 'home collection book karna hai', 'beti ka blood test book karna hai'])('"%s" never gets a doctor\'s times', async (message) => {
      expect((await clinic.say(message)).join()).not.toContain('Dr.');
      expect(await reasons()).toEqual([expect.stringContaining('book a test')]);
    });

    it.each(['ultrasound book karna hai', 'parso ultrasound karwana hai', 'I want to book an ultrasound'])('"%s" gets times with the doctor who does it', async (message) => {
      expect((await clinic.say(message))[0]).toMatch(/Dr. Ritu Bose[\s\S]*1\./);
      expect(await reasons()).toEqual([]);
    });

    it('goes to staff when nobody at the clinic does an ultrasound', async () => {
      await clinic.store.doctors.update('d4', { active: false });
      expect((await clinic.say('ultrasound book karna hai')).join()).not.toContain('Dr.');
      expect(await reasons()).toEqual([expect.stringContaining('book a test')]);
    });

    it('"heart checkup karwana hai" is a visit to that doctor', async () => {
      expect((await clinic.say('heart checkup karwana hai'))[0]).toContain('Kulkarni');
    });

    it('asks for the child\'s details before a vaccination', async () => {
      expect((await clinic.say('bachche ka vaccination book karna hai'))[0]).toContain('date of birth');
    });
  });

  it.each([['thyroid test aur vitamin d ka price', ['Thyroid test: ₹400', 'Vitamin D test: ₹900']], ['thyroid ka rate', ['Thyroid test (₹400)']]])('answers every test in "%s"', async (question, answers) => {
    const [reply] = await clinic.say(question);
    for (const answer of answers) expect(reply).toContain(answer);
    expect(reply).not.toContain('Diabetes');
  });

  it.each(['fees kitni hai', 'address bhejo', 'thank you', 'female doctor hai kya'])('"%s" while choosing a time leaves the choice open', async (question) => {
    await clinic.say('skin doctor ka appointment chahiye');
    await clinic.say(question);
    expect((await clinic.say('1')).join()).toContain('confirm');
    expect(await clinic.store.appointments.list()).toMatchObject([{ doctorId: 'd1', status: 'booked' }]);
  });

  it.each(['time change karna hai', 'can I change the time', 'date badalni hai', 'समय बदलना है'])('"%s" offers new times for the visit', async (message) => {
    await clinic.say('skin doctor ka appointment chahiye');
    await clinic.say('1');
    expect((await clinic.say(message))[0]).toMatch(/Rao[\s\S]*1\./);
    expect(await waiting()).toEqual([]);
  });

  it('gives the fee of the doctor the patient is choosing a time with', async () => {
    await clinic.say('skin doctor ka appointment chahiye');
    const [reply] = await clinic.say('fees kitni hai');
    expect(reply).toContain('Dr. Anika Rao');
    expect(reply).not.toContain('Kulkarni');
  });

  it('gives a wish for a woman or a man to staff', async () => {
    await clinic.say('lady doctor chahiye');
    expect(await clinic.store.handoffs.list()).toMatchObject([{ queue: 'front_desk', blockedReason: expect.stringContaining('a woman or a man') as string }]);
  });

  it('asks a clinic with one doctor nothing', async () => {
    for (const id of ['d2', 'd3', 'd4']) await clinic.store.doctors.update(id, { active: false });
    expect((await clinic.say('appointment chahiye'))[0]).toMatch(/Dr\. Anika Rao[\s\S]*1\./);
  });
});
