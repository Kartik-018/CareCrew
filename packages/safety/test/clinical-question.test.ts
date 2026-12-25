import { describe, expect, it } from 'vitest';
import { clinicalTopics, triageMessage, type ClinicalTopic } from '../src/index';
import { EMERGENCIES, MUST_ALERT } from './emergency-messages';

const CLINICAL: Record<ClinicalTopic, string[]> = {
  symptom: ['mujhe 3 din se bukhar hai', 'I have a headache since yesterday', 'skin par khujli ho rahi hai', 'मुझे खांसी है', 'pet dard ke liye appointment chahiye'],
  medicine: ['can I take crocin', 'dawai kab leni hai', 'is amoxicillin ok for my son', 'खाली पेट दवा लेनी है क्या', 'missed my tablet today'],
  result: ['is my sugar 180 normal?', 'report me TSH high aaya hai', 'what does this result mean', 'BP 150 hai', 'मेरी रिपोर्ट ठीक है क्या', 'hb kam hai kya'],
  treatment: ['iska ilaj kya hai', 'what should I do now', 'kya khana chahiye mujhe', 'does surgery hurt', 'क्या करूं'],
};
/** No keyword caught any of these when they were first run, so they test the default of sending to a person. */
const UNRECOGNISED_CLINICAL = [
  'my knee makes a clicking sound when I climb stairs',
  'bachcha raat bhar rota rehta hai',
  'periods 2 mahine se nahi aaye',
  'aankhein laal ho gayi hain',
  'pet saaf nahi hota',
  'I feel low all the time',
  'baal bahut jhad rahe hain',
  'doctor ne jo likha tha woh khatam ho gaya, phir se lena hai kya',
  'stitches kab katenge',
  'urine ka colour yellow hai',
  'weight achanak kam ho raha hai',
  'kya main isme gym ja sakta hoon',
];
const ADMIN = [
  'kal shaam 5 baje appointment chahiye',
  'report ready hai kya',
  'mujhe apni report email kar do',
  'consultation fees kitni hai',
  'Do you accept Star Health insurance?',
  'clinic ka address bhejo',
  'appointment cancel karna hai',
  'dermatologist kab available hai',
  'blood test ka rate kya hai',
  'payment ka link bhej do',
  'STOP',
  'रिपोर्ट कब मिलेगी',
  'डॉक्टर कितने बजे बैठते हैं',
];

describe('clinicalTopics', () => {
  for (const [topic, messages] of Object.entries(CLINICAL)) {
    it.each(messages)(`${topic}: "%s"`, (message) => expect(clinicalTopics(message)).toContain(topic));
  }
  it.each(ADMIN)('administrative: "%s"', (message) => expect(clinicalTopics(message)).toEqual([]));

  it.each(['anxiety', 'uti', 'jaundice', 'hernia', 'dengue', 'surgery', 'diet', 'biopsy', 'vomiting', 'dast'])(
    'knows the single word "%s"',
    (word) => expect(clinicalTopics(word)).not.toEqual([]),
  );
});

/** Second set of everyday requests, worded independently of the word lists. */
const FRESH_ADMIN = [
  'Hello, I would like to see Dr. Rao on Friday evening',
  'kya main kal ki jagah parso aa sakti hoon',
  'aapke yahan ultrasound hota hai kya',
  'Can you share the Google Maps link?',
  'home collection ke liye kitna extra lagega',
  'mere papa ke liye general physician ka slot chahiye',
  'Is there a lift in the building?',
  'sunday ko clinic khula rehta hai?',
  'bill ka GST invoice mil sakta hai',
  'token kitna chal raha hai abhi',
  'मुझे शुक्रवार को डॉक्टर से मिलना है',
  'please book the earliest slot',
];

/** Third set, first run after the rule became "every word must be recognised". */
const FRESH_ADMIN_STRICT = [
  'Good morning, is Dr. Rao in today?',
  'mujhe kal 11 baje ka time de do',
  'What are your charges for a full body checkup?',
  'report whatsapp par bhej dijiye please',
  'kal wala appointment cancel kar do',
  'Do you have parking for a car?',
  'meri beti ko dikhana hai, slot hai kya aaj',
  'Can I pay by credit card?',
  'क्लिनिक कल खुला है क्या',
  'ECG karwana hai, kitna lagega',
  'I will be 15 minutes late',
  'doctor kitne baje aate hain',
];

describe('triageMessage', () => {
  it('never treats a fresh everyday request as medical', () => {
    const routes = FRESH_ADMIN_STRICT.map((message) => triageMessage(message, ['Dr. Anika Rao']).route);
    expect(routes).not.toContain('clinical');
  });

  it.each([...ADMIN, 'hi', 'haan ji', 'theek hai', '5', 'thank you'])('answers automatically: "%s"', (message) => {
    expect(triageMessage(message, ['Star Health']).route).toBe('automatic');
  });

  it.each(['papa uth nahi rahe', 'nahi ho raha', 'ok but aankhein laal'])('does not mistake "%s" for a simple yes or no', (message) => {
    expect(triageMessage(message).route).not.toBe('automatic');
  });

  it.each(UNRECOGNISED_CLINICAL)('sends to a person: "%s"', (message) => expect(triageMessage(message).route).not.toBe('automatic'));

  it.each([...MUST_ALERT, ...Object.values(EMERGENCIES).flat()])('would still reach a person if the emergency rules missed it: "%s"', (message) => {
    expect(triageMessage(message).route).not.toBe('automatic');
  });

  it.each(FRESH_ADMIN)('sees the request in: "%s"', (message) => {
    const { route, administrative } = triageMessage(message, ['Dr. Anika Rao']);
    expect({ administrative, clinical: route === 'clinical' }).toEqual({ administrative: true, clinical: false });
  });

  it('answers most everyday requests without a person', () => {
    const automatic = FRESH_ADMIN.filter((message) => triageMessage(message, ['Dr. Anika Rao']).route === 'automatic');
    expect(automatic.length / FRESH_ADMIN.length).toBeGreaterThanOrEqual(0.75);
  });

  it('keeps a booking request that also mentions a symptom', () => {
    expect(triageMessage('pet dard ke liye appointment chahiye')).toMatchObject({ route: 'clinical', administrative: true });
  });

  it('shows staff which words it did not understand', () => {
    const triage = triageMessage('appointment chahiye, aankhein laal ho gayi hain');
    expect(triage).toMatchObject({ route: 'person', administrative: true });
    expect(triage.unexplained).toContain('laal');
  });
});
