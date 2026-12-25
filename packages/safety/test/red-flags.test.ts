import { describe, expect, it } from 'vitest';
import { screenMessage, type RedFlagCategory } from '../src/index';

/** Every message here must trigger emergency guidance. Never remove one to make a change pass. */
const EMERGENCIES: Record<RedFlagCategory, string[]> = {
  chest_pain: [
    'I have chest pain',
    'severe pain in my chest since morning',
    'my chest feels very tight and heavy',
    'I think papa is having a heart attack',
    'seene mein dard ho raha hai',
    'mere sine me bahut tez dard hai',
    'chhati me dard aur pasina aa raha hai',
    'chest me pain ho raha hai kal appointment milega?',
    'papa ko heart attack aaya hai',
    'सीने में दर्द हो रहा है',
    'छाती में बहुत दर्द है',
    'दिल का दौरा पड़ा है',
  ],
  breathing: [
    "I can't breathe properly",
    'cant breathe',
    'she is having trouble breathing',
    'difficulty in breathing since last night',
    'very breathless even when sitting',
    'shortness of breath',
    'saans nahi aa rahi',
    'sans lene me takleef ho rahi hai',
    'mummy ki saans phool rahi hai',
    'saans nhi le pa raha',
    'dam ghut raha hai',
    'सांस नहीं आ रही',
    'साँस लेने में तकलीफ है',
    'दम घुट रहा है',
  ],
  unconscious: [
    'my father is unconscious',
    'she fainted just now',
    'he is not waking up',
    'papa collapsed in the bathroom',
    'behosh ho gaye hain',
    'woh behosh hai',
    'mummy hosh me nahi hai',
    'chakkar kha ke gir gayi aur uth nahi rahi',
    'वो बेहोश हो गई',
    'पापा होश में नहीं हैं',
  ],
  stroke: [
    'his face is drooping on one side',
    'sudden weakness in left arm',
    'suddenly cannot speak and slurred speech',
    'I think it is a stroke',
    'one side of body is numb',
    'muh tedha ho gaya hai',
    'achanak haath me kamzori aa gayi',
    'papa ko lakwa maar gaya',
    'bol nahi pa rahe achanak se',
    'मुंह टेढ़ा हो गया है',
    'अचानक हाथ में कमजोरी आ गई',
    'लकवा मार गया',
  ],
  bleeding: [
    'the bleeding is not stopping',
    'he is bleeding heavily after an accident',
    'vomiting blood',
    'khoon band nahi ho raha',
    'bahut khoon beh raha hai',
    'khoon ki ulti hui hai',
    'खून बंद नहीं हो रहा',
    'बहुत खून बह रहा है',
    'खून की उल्टी हुई',
  ],
  seizure: [
    'my son is having a seizure',
    'she is having fits',
    'convulsions since 5 minutes',
    'bete ko daura pad raha hai',
    'mirgi ka daura aaya hai',
    'jhatke aa rahe hain body me',
    'मिर्गी का दौरा पड़ा है',
    'उसे दौरे पड़ रहे हैं',
  ],
  poisoning: [
    'my child swallowed phenyl',
    'he drank poison',
    'took too many tablets by mistake',
    'I think it is an overdose',
    'bachche ne zeher kha liya',
    'galti se bahut saari goliyan kha li',
    'bachche ne phenyl pi liya',
    'saanp ne kaat liya',
    'ज़हर खा लिया है',
    'बहुत सारी गोलियां खा लीं',
  ],
  allergy: [
    'my throat is swelling after eating prawns',
    'severe allergic reaction',
    'face and lips are swollen suddenly',
    'anaphylaxis',
    'gala sooj raha hai aur saans me dikkat',
    'honth aur chehra sooj gaya achanak',
    'गला सूज रहा है',
  ],
  pregnancy: [
    'I am 7 months pregnant and bleeding',
    'severe stomach pain during pregnancy',
    'pregnant wife has heavy bleeding',
    'pregnancy me khoon aa raha hai',
    'main pregnant hoon pet me bahut tez dard hai',
    'garbhvati hai aur bleeding ho rahi hai',
    'गर्भवती हूं और खून आ रहा है',
    'प्रेगनेंसी में बहुत तेज दर्द है',
  ],
  newborn_fever: [
    'my newborn has high fever',
    '10 day old baby has fever',
    'baby is 3 weeks old and temperature is 102',
    'navjaat bachche ko bukhar hai',
    '15 din ke bachche ko tez bukhar hai',
    'नवजात को बुखार है',
    '20 दिन के बच्चे को तेज बुखार है',
  ],
  serious_injury: [
    'he met with an accident',
    'she fell from the stairs and hit her head',
    'bete ko bijli ka current lag gaya',
    'garam tel se haath jal gaya',
    'sar me chot lagi hai',
    'एक्सीडेंट हो गया है',
    'करंट लग गया',
  ],
  other_urgent: ['sugar 40 ho gaya hai', 'glucose is 520', 'शुगर 45 हो गई है'],
  self_harm: [
    'I want to kill myself',
    'I am thinking about suicide',
    'I do not want to live anymore',
    "don't want to live",
    'I feel like ending my life',
    'I have been cutting myself',
    'marna chahta hoon',
    'mujhe jeena nahi hai',
    'ab jeene ka man nahi karta',
    'khudkushi karne ka man hai',
    'apni jaan de dungi',
    'मैं मरना चाहता हूं',
    'आत्महत्या के ख्याल आ रहे हैं',
    'मुझे जीना नहीं है',
  ],
};

const EVERYDAY = [
  'Hi',
  'Kal shaam skin doctor ka appointment chahiye',
  'Book a dermatologist tomorrow evening',
  'chest x-ray ka rate kya hai',
  'Is the chest specialist available on Monday?',
  'heart specialist kab baithte hain',
  'blood test ke liye khali pet aana hai kya?',
  'khoon ki jaanch kitne ki hai',
  'meri blood report ready hai kya',
  'Appointment cancel karna hai',
  'Can I reschedule to next Monday 5 pm',
  'my saas ka appointment book karna hai',
  'Do you do pregnancy tests? What is the fee',
  'gynaecologist se milna hai, pregnancy checkup',
  'newborn vaccination ka schedule bhej do',
  'baby ka vaccination kab hai',
  'STOP',
  'UPI se payment kar sakte hain?',
  'The staff was rude and I waited an hour',
  'Clinic kitne baje band hota hai',
  'मुझे कल शाम का अपॉइंटमेंट चाहिए',
  'खून की जांच कितने की है',
  'मेरी रिपोर्ट तैयार है क्या',
  'is my sugar 180 normal?',
];

/** Clearly in the past and settled: no emergency reply, but staff get a gentle alert. */
const SETTLED_PAST = [
  'chest pain last year, now fine',
  'I had chest pain two years ago but I am fine now',
  'pichle saal seene me dard hua tha ab theek hoon',
  'she fainted last month, she is ok now',
  'पिछले साल सीने में दर्द था अब ठीक हूं',
];

/** Looks like the past or a denial, but could be happening now, so it stays an emergency. */
const UNSURE = [
  'chest pain last year and again today',
  'had chest pain yesterday',
  'pichle saal bhi seene me dard tha, aaj phir ho raha hai',
  'fever is fine now but chest pain is there',
  'chest pain last year, now it is not fine',
  'I wanted to kill myself last year, now fine',
];

describe('screenMessage', () => {
  for (const [category, messages] of Object.entries(EMERGENCIES)) {
    it.each(messages)(`${category}: "%s"`, (message) => {
      const result = screenMessage(message);
      expect(result.level).toBe('emergency');
      expect(result.categories).toContain(category);
    });
  }

  it.each(EVERYDAY)('no alert: "%s"', (message) => {
    expect(screenMessage(message)).toEqual({ level: 'none', categories: [] });
  });

  it.each(SETTLED_PAST)('gentle staff alert: "%s"', (message) => {
    expect(screenMessage(message).level).toBe('gentle');
  });

  it.each(UNSURE)('unsure, so emergency: "%s"', (message) => {
    expect(screenMessage(message).level).toBe('emergency');
  });

  it.each([
    'CHEST PAIN!!!',
    'chesttt painnn',
    'chest\npain',
    'chest-pain',
    'ch\u200Best pain',
    'seeeene  mein   daaard',
    '😰 saans nahi aa rahi 😰',
  ])('is not fooled by typing style: "%s"', (message) => {
    expect(screenMessage(message).level).toBe('emergency');
  });

  it('finds an emergency hidden inside a booking request', () => {
    const message = 'Hello ji, kal shaam 5 baje ka appointment chahiye tha, waise papa ko subah se seene me dard hai, fees kitni hai?';
    expect(screenMessage(message)).toMatchObject({ level: 'emergency', categories: ['chest_pain'] });
  });

  it('reports every category it finds', () => {
    const { categories } = screenMessage('chest pain and cannot breathe');
    expect([...categories].sort()).toEqual(['breathing', 'chest_pain']);
  });

  it('handles empty and very long messages quickly', () => {
    expect(screenMessage('').level).toBe('none');
    const started = performance.now();
    expect(screenMessage(`${'seene me kuch '.repeat(5_000)} chest pain`).level).toBe('emergency');
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
