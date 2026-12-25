import type { Clinic, Doctor, Entities, Role } from '@carecrew/core';

type Draft<T> = Omit<T, 'clinicId' | 'createdAt' | 'updatedAt'>;

export interface DemoClinic {
  clinic: Draft<Clinic>;
  doctors: Draft<Doctor>[];
  staff: { name: string; role: Role; doctorId?: string }[];
  knowledge: Omit<Draft<Entities['knowledge']>, 'id'>[];
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6];
const session = (start: string, end: string, days = WEEKDAYS) => days.map((weekday) => ({ weekday, hours: { start, end }, breaks: [] }));
const consentTexts = (clinic: string) => ({
  care: {
    en: `${clinic} may send me messages about my appointments, reports, payments and follow-ups.`,
    hi: `${clinic} मुझे अपॉइंटमेंट, रिपोर्ट, भुगतान और फ़ॉलो-अप के बारे में मैसेज भेज सकता है।`,
    hinglish: `${clinic} mujhe appointment, report, payment aur follow-up ke messages bhej sakta hai.`,
  },
  marketing: {
    en: `${clinic} may send me offers and news. I can stop at any time.`,
    hi: `${clinic} मुझे ऑफ़र और खबरें भेज सकता है। मैं इसे कभी भी बंद कर सकता/सकती हूँ।`,
    hinglish: `${clinic} mujhe offers aur news bhej sakta hai. Main ise kabhi bhi band kar sakta/sakti hoon.`,
  },
  guardian: {
    en: `I am the parent or guardian of this patient and agree to receive messages about their care from ${clinic}.`,
    hi: `मैं इस मरीज़ का/की माता-पिता या अभिभावक हूँ और ${clinic} से इनकी देखभाल के मैसेज पाने के लिए सहमत हूँ।`,
    hinglish: `Main is patient ka/ki parent ya guardian hoon aur ${clinic} se inki care ke messages paane ke liye agree karta/karti hoon.`,
  },
});

/** Invented clinics. Any likeness to a real clinic or person is accidental. */
export const demoClinics: readonly DemoClinic[] = [
  {
    clinic: {
      id: 'demo-clinic',
      name: 'Neem Tree Clinic',
      kind: 'clinic',
      city: 'Demo City',
      address: '12 Example Road, Demo Nagar',
      phone: '+911000000100',
      emergencyNumbers: { ambulance: '108' },
      hours: WEEKDAYS.map((weekday) => ({ weekday, open: '09:00', close: '21:00' })),
      consentTexts: consentTexts('Neem Tree Clinic'),
      retentionDays: 1095,
      reviewLink: 'https://example.com/review/neem-tree',
    },
    doctors: [
      { id: 'demo-dr-rao', name: 'Dr. Anika Rao', speciality: 'Dermatology', consultMinutes: 15, feePaise: 70_000, sessions: session('17:00', '20:30'), leaveDays: [], active: true },
      { id: 'demo-dr-kulkarni', name: 'Dr. Sameer Kulkarni', speciality: 'Cardiology', consultMinutes: 20, feePaise: 100_000, sessions: session('10:00', '13:00', [1, 3, 5, 6]), leaveDays: [], active: true },
      { id: 'demo-dr-iyer', name: 'Dr. Meera Iyer', speciality: 'Paediatrics', consultMinutes: 15, feePaise: 60_000, sessions: [...session('09:30', '12:30'), ...session('17:30', '19:30')], leaveDays: [], active: true },
      { id: 'demo-dr-sheikh', name: 'Dr. Imran Sheikh', speciality: 'General Medicine', consultMinutes: 10, feePaise: 50_000, sessions: [...session('09:00', '13:00'), ...session('18:00', '21:00')], leaveDays: [], active: true },
    ],
    staff: [
      { name: 'Kavita Demo', role: 'receptionist' },
      { name: 'Joseph Demo', role: 'nurse' },
      { name: 'Dr. Anika Rao', role: 'doctor', doctorId: 'demo-dr-rao' },
      { name: 'Farah Demo', role: 'billing' },
      { name: 'Nikhil Demo', role: 'manager' },
      { name: 'Asha Demo', role: 'admin' },
    ],
    knowledge: [
      { kind: 'service', title: 'ECG', body: 'ECG is done at the clinic, Monday to Saturday, 9 am to 8 pm.', pricePaise: 40_000 },
      { kind: 'package', title: 'Family health check-up', body: 'A check-up for two adults. Please book one day before.', pricePaise: 350_000 },
      { kind: 'insurance', title: 'Star Health', body: 'Cashless consultation is not offered. We give the papers you need to claim.' },
      { kind: 'preparation', title: 'First visit', body: 'Please bring a photo ID and any earlier reports. Arrive 10 minutes before your time.' },
      { kind: 'faq', title: 'Parking', body: 'Parking for cars and two-wheelers is behind the building.' },
      { kind: 'policy', title: 'Cancellation', body: 'You can cancel or change your visit free of charge up to 2 hours before.' },
    ],
  },
  {
    clinic: {
      id: 'demo-lab',
      name: 'Clearview Diagnostics',
      kind: 'lab',
      city: 'Demo City',
      address: '4 Sample Street, Demo Nagar',
      phone: '+911000000200',
      emergencyNumbers: { ambulance: '108' },
      hours: [0, ...WEEKDAYS].map((weekday) => ({ weekday, open: '07:00', close: '20:00' })),
      consentTexts: consentTexts('Clearview Diagnostics'),
      retentionDays: 1095,
    },
    doctors: [
      { id: 'demo-dr-bose', name: 'Dr. Ritu Bose', speciality: 'Radiology', consultMinutes: 20, feePaise: 120_000, sessions: session('08:00', '14:00'), leaveDays: [], active: true },
    ],
    staff: [
      { name: 'Tara Demo', role: 'receptionist' },
      { name: 'Dev Demo', role: 'manager' },
    ],
    knowledge: [
      { kind: 'service', title: 'Ultrasound', body: 'Ultrasound is by appointment, Monday to Saturday.', pricePaise: 120_000 },
      { kind: 'service', title: 'Home sample collection', body: 'Home collection is available from 7 am to 11 am. Please book one day before.', pricePaise: 10_000 },
      { kind: 'preparation', title: 'Fasting tests', body: 'Follow the instructions printed on your test request. Call us if you are unsure.' },
    ],
  },
];

const FIRST = ['Aarav', 'Diya', 'Kabir', 'Ishita', 'Rohan', 'Sana', 'Vivaan', 'Neha', 'Arjun', 'Pooja', 'Zoya', 'Harsh', 'Lakshmi', 'Manav', 'Ritika', 'Samuel', 'Tanvi', 'Yusuf', 'Bhavna', 'Gurpreet'];
const LAST = ['Demo', 'Sample', 'Example', 'Testwala'];
/** Plainly invented names, one per patient. */
export const demoName = (index: number) => `${FIRST[index % FIRST.length]} ${LAST[Math.floor(index / FIRST.length) % LAST.length]}`;
/** Indian mobile numbers never start with 1, so these can never reach a real person. */
export const demoPhone = (index: number) => `+911${String(index).padStart(9, '0')}`;
