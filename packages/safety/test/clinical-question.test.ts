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

const OFFERS = ['Radiology', 'General Medicine', 'Ultrasound', 'ECG', 'Complete blood count (CBC)', 'Thyroid profile', 'Blood sugar test', 'Vitamin D test', 'Full body check-up', 'Home sample collection'];
const WHICH_TEST = [
  'thyroid profile kyun karwana hai',
  'cbc karwana zaroori hai kya',
  'test karwana zaroori hai kya',
  'kya thyroid test zaroori hai',
  'is the test necessary',
  'should i get a thyroid test',
  'kya mujhe test karwana chahiye',
  'kaunsa test karwana chahiye',
  'which test should i do',
  'kaun sa test karwau',
  'thyroid test kab karwana chahiye',
  'kitni baar test karwana hai',
  'how often should i get the sugar test',
  'cbc kab karwana hai',
  'do i really need this scan',
  'why do i need an ultrasound',
  'ultrasound kyun karwana hai',
  'thyroid kab karwana chahiye',
  'kaunsa package lena chahiye',
  'mere liye konsa package sahi hai',
  'ecg karwana padega kya',
  'doctor ne test bola hai kab karwana hai',
  'kaunse test karane chahiye',
  'should she get an mri',
  'do i need a scan',
  'कौन सा टेस्ट करवाना चाहिए',
  'क्या टेस्ट जरूरी है',
  'kitne din baad test repeat karna hai',
  'which package should i take',
  'xray kyun chahiye',
  'is this scan needed',
  'full body checkup karwana chahiye kya',
  'what tests do i need',
  'i want to know which tests i should get done',
];
const ABOUT_A_TEST = [
  'do i need an appointment for a test',
  'do i need to bring my report for the ultrasound',
  'test ki report kab milegi',
  'ultrasound kab hota hai',
  'test kab hota hai',
  'which tests do you offer',
  'kaunse test hote hain',
  'why was my test cancelled',
  'should i come tomorrow for the test',
  'can i do the test tomorrow',
  'test karwana hai',
  'mujhe ecg karwana hai kal',
  'kal subah ultrasound karwana hai',
  'home collection karwana hai',
  'test ke liye kab aana hai',
  'sample dene kab aau',
  'ecg kab hoti hai',
  'kitne test hain package mein',
  'kitna time lagega test mein',
  'package me kaunse test hain',
  'do i need an appointment for cbc',
  'what does the package include',
  'kaunsa test kitne ka hai',
  'kya test sunday ko hota hai',
  'test ka appointment chahiye',
  'test ke liye appointment zaroori hai kya',
  'i need an ultrasound tomorrow',
  'need to book a scan',
  'i need a blood test tomorrow morning',
  'do you do blood tests',
  'test kab karwa sakte hain',
  'what time should i come for the test',
  'should i bring my old reports for the scan',
  'full body checkup karwana hai',
  'which tests are in the package',
];
const ASKS_FOR_TEST = ['cbc karwana hai', 'mujhe kal thyroid karwana hai', 'thyroid ka rate', 'vitamin d aur thyroid dono ka price', 'cbc and thyroid price', 'ultrasound available hai kal', 'sabse jaldi kaunsa slot hai', 'earliest appointment'];

describe('questions about tests', () => {
  it.each(WHICH_TEST)('a doctor decides: "%s"', (message) => expect(triageMessage(message, [], OFFERS).route).not.toBe('automatic'));
  it.each(ABOUT_A_TEST)('not medical: "%s"', (message) => expect(triageMessage(message, [], OFFERS).topics).toEqual([]));
  it.each(ASKS_FOR_TEST)('the crew can answer: "%s"', (message) => expect(triageMessage(message, [], OFFERS).route).toBe('automatic'));
  it.each(['thyroid rate badh gaya', 'vitamin d rate kam hai', 'thyroid price aur dawa ka price', 'thyroid ka operation karwana hai', 'diabetes ka ilaj karwana hai'])('still for a doctor: "%s"', (message) => expect(triageMessage(message, [], OFFERS).route).toBe('clinical'));
});
