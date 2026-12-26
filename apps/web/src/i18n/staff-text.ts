/**
 * Rules and agents save their notes for staff in English, because one record can be read in both languages. This is the
 * same in Hindi. `{}` stands for a value. A test fails if a note in the code is missing here.
 */
const HINDI: Readonly<Record<string, string>> = {
  // Why the Supervisor stopped or held a message
  'Mentions a medicine': 'दवा का नाम या ज़िक्र है',
  'Gives a dose or how often to take something': 'खुराक या कितनी बार लेना है, यह बताता है',
  'Suggests what condition the patient has': 'यह बताता है कि मरीज़ को क्या बीमारी हो सकती है',
  'Says what a result means': 'जाँच के नतीजे का मतलब बताता है',
  'Gives medical advice or reassurance': 'इलाज की सलाह या तसल्ली देता है',
  'The patient asked us to stop messaging': 'मरीज़ ने मैसेज बंद करने को कहा है',
  'The patient is under 18 and a guardian has not agreed yet': 'मरीज़ 18 साल से छोटा है और अभिभावक ने अभी सहमति नहीं दी है',
  'The patient has not agreed to {} messages': 'मरीज़ ने इस तरह के मैसेज के लिए सहमति नहीं दी है ({})',
  'More than 24 hours since the patient wrote, so only an approved template can be sent': 'मरीज़ को लिखे 24 घंटे से ज़्यादा हो गए हैं, इसलिए सिर्फ़ मंज़ूर टेम्पलेट भेजा जा सकता है',
  'WhatsApp has not approved this template': 'WhatsApp ने इस टेम्पलेट को मंज़ूरी नहीं दी है',
  'Contains health details, and the patient has not confirmed who they are': 'इसमें सेहत की जानकारी है, और मरीज़ की पहचान की पुष्टि नहीं हुई है',
  'Marketing messages cannot mention health conditions': 'ऑफ़र वाले मैसेज में बीमारी का ज़िक्र नहीं हो सकता',
  'Uses {} words or numbers that are not in approved wording or records': 'इसमें {} ऐसे शब्द या नंबर हैं जो मंज़ूर शब्दों या रिकॉर्ड में नहीं हैं',
  'Discounts, waivers and refunds need staff approval': 'छूट, माफ़ी और रिफ़ंड के लिए स्टाफ़ की मंज़ूरी चाहिए',
  'This agent is set to draft only': 'इस एजेंट को सिर्फ़ ड्राफ़्ट लिखने की इजाज़त है',
  'This agent asks before it sends private links or payment details': 'यह एजेंट निजी लिंक या भुगतान की जानकारी भेजने से पहले पूछता है',

  // Tasks for the front desk
  'The patient would like to talk to a person. Please call or write to them': 'मरीज़ किसी से बात करना चाहते हैं। कृपया उन्हें फ़ोन करें या लिखें',
  'The patient has a question about a bill, or needs a receipt or a copy. Please answer them': 'मरीज़ को बिल के बारे में कुछ पूछना है, या रसीद या कॉपी चाहिए। कृपया उन्हें जवाब दें',
  'The patient says they have paid, but a bill is still open. Please check the payment': 'मरीज़ कहते हैं कि भुगतान हो चुका है, पर बिल अभी बाकी दिख रहा है। कृपया भुगतान जाँचें',
  'A link, a form or a code does not work for the patient. Please help them': 'मरीज़ के लिए कोई लिंक, फ़ॉर्म या कोड काम नहीं कर रहा। कृपया उनकी मदद करें',
  'The patient would like to book a test, a package or a sample collection. Please agree a time with them': 'मरीज़ कोई टेस्ट, पैकेज या सैंपल कलेक्शन बुक करना चाहते हैं। कृपया उनके साथ समय तय करें',
  'The patient would like to see a woman or a man. Please help them choose a doctor': 'मरीज़ महिला या पुरुष डॉक्टर से मिलना चाहते हैं। कृपया डॉक्टर चुनने में उनकी मदद करें',
  'WhatsApp could not deliver a message. This number may not be on WhatsApp. Please call the patient': 'WhatsApp मैसेज नहीं पहुँचा सका। शायद यह नंबर WhatsApp पर नहीं है। कृपया मरीज़ को फ़ोन करें',
  'WhatsApp did not send a message, because the patient has not written in the last 24 hours. Please call them': 'WhatsApp ने मैसेज नहीं भेजा, क्योंकि मरीज़ ने पिछले 24 घंटे में नहीं लिखा है। कृपया फ़ोन करें',
  'This patient does not accept messages from the clinic on WhatsApp. Please call them if it is important': 'यह मरीज़ WhatsApp पर क्लिनिक के मैसेज नहीं लेता। ज़रूरी हो तो फ़ोन करें',
  'WhatsApp could not deliver a message to this patient. Please call them if it is important': 'WhatsApp इस मरीज़ तक मैसेज नहीं पहुँचा सका। ज़रूरी हो तो फ़ोन करें',
  'CareCrew was interrupted while it worked on this message. Please check whether it was answered': 'इस मैसेज पर काम बीच में रुक गया था। कृपया देखें कि जवाब गया या नहीं',
  'The patient sent {}, which CareCrew cannot open. Please call them if they do not write': 'मरीज़ ने {} भेजा है, जिसे CareCrew नहीं खोल सकता। वे लिखकर न बताएँ तो फ़ोन करें',
  'a voice message': 'वॉइस मैसेज',
  'a photo': 'फ़ोटो',
  'a video': 'वीडियो',
  'a document': 'डॉक्यूमेंट',
  'a location': 'लोकेशन',
  'a contact': 'कॉन्टैक्ट',
  something: 'कुछ',
  'Another patient already has the number this person shared. Please check whether they are the same person': 'इन्होंने जो नंबर दिया है, वह पहले से किसी और मरीज़ का है। कृपया देखें कि दोनों एक ही हैं या नहीं',
  'This patient has moved to another WhatsApp number. Please ask for the new number and correct it here': 'मरीज़ ने अपना WhatsApp नंबर बदल लिया है। कृपया नया नंबर पूछकर यहाँ ठीक करें',
  'A parent or guardian must agree before we can reply. Please call them': 'जवाब देने से पहले माता-पिता या अभिभावक की सहमति चाहिए। कृपया उन्हें फ़ोन करें',
  'The comment mentions something medical, so it is in the clinical inbox.': 'इसमें बीमारी से जुड़ी बात है, इसलिए यह डॉक्टर की टीम के पास है।',
  'The patient could not be confirmed. Check who they are before sharing anything': 'मरीज़ की पहचान की पुष्टि नहीं हो सकी। कुछ भी बताने से पहले पहचान जाँचें',
  'There is no date of birth on record, so the patient could not be confirmed': 'रिकॉर्ड में जन्मतिथि नहीं है, इसलिए मरीज़ की पहचान की पुष्टि नहीं हो सकी',
  'The guardian could not be confirmed. Please call them': 'अभिभावक की पुष्टि नहीं हो सकी। कृपया उन्हें फ़ोन करें',
  'The parent has their own record here. Please add the child and book for them': 'माता या पिता का यहाँ अपना रिकॉर्ड है। कृपया बच्चे को जोड़ें और उनके लिए बुक करें',

  // The activity record
  Acknowledged: 'ज़िम्मेदारी ली',
  Approved: 'मंज़ूर',
  'Approved with changes': 'बदलाव के साथ मंज़ूर',
  Cancelled: 'रद्द किया',
  'Clinic details': 'क्लिनिक की जानकारी',
  Closed: 'बंद किया',
  'Consent texts': 'सहमति के शब्द',
  'Data requested by the patient': 'मरीज़ ने अपनी जानकारी माँगी',
  Dismissed: 'हटाया',
  Done: 'पूरा हुआ',
  "Erased at the patient's request": 'मरीज़ के कहने पर मिटाया',
  Moved: 'समय बदला',
  'New clinic': 'नया क्लिनिक',
  'New password': 'नया पासवर्ड',
  'New wording withdrawn': 'नए शब्द वापस लिए',
  'Opened by the patient with a private link': 'मरीज़ ने निजी लिंक से खोला',
  'Opened the file': 'फ़ाइल खोली',
  'Opened the list': 'सूची खोली',
  'Opened the report': 'रिपोर्ट खोली',
  'Paid at the desk': 'डेस्क पर भुगतान हुआ',
  'Paused the agents': 'एजेंट रोके',
  'Payment reminder': 'भुगतान का रिमाइंडर',
  Ready: 'तैयार',
  Refused: 'मना किया',
  'Registration form sent by the patient': 'मरीज़ ने रजिस्ट्रेशन फ़ॉर्म भेजा',
  Rejected: 'नामंज़ूर',
  Resolved: 'सुलझाया',
  'Resumed the agents': 'एजेंट फिर चालू किए',
  'Safety and Supervisor cannot be changed': 'सुरक्षा और सुपरवाइज़र को बदला नहीं जा सकता',
  'Sign-in refused': 'साइन-इन नहीं होने दिया',
  Searched: 'खोजा',
  Stopped: 'रोका',
  'Tried again': 'फिर कोशिश की',
  'WhatsApp rates': 'WhatsApp के दाम',
  'Wording approved': 'शब्द मंज़ूर',
  'Wording rejected': 'शब्द नामंज़ूर',
  'Checked with WhatsApp: {} sent, {} refused, {} changed': 'WhatsApp से जाँचा: {} भेजे, {} नामंज़ूर, {} बदले',
  'Claim {}': 'क्लेम {}',
  'Kept until {} by law, then erased': 'कानून के अनुसार {} तक रखा जाएगा, फिर मिटा दिया जाएगा',
  'New wording for {} ({})': '{} ({}) के लिए नए शब्द',
  'Nightly clean-up: {} patients, {} messages, {} log entries': 'रात की सफ़ाई: {} मरीज़, {} मैसेज, {} लॉग',
  'Records are kept for {} days': 'रिकॉर्ड {} दिन तक रखे जाते हैं',
  'Backup of the whole clinic': 'पूरे क्लिनिक का बैकअप',
  'Backup of the whole clinic, from the command line': 'पूरे क्लिनिक का बैकअप, कमांड लाइन से',
  'Backup from {} put back': '{} का बैकअप वापस रखा',
  'Backup from {} put back, from the command line': '{} का बैकअप वापस रखा, कमांड लाइन से',
};

const PATTERNS = Object.entries(HINDI)
  .filter(([english]) => english.includes('{}'))
  .map(([english, hindi]) => ({ pattern: new RegExp(`^${english.split('{}').map((part) => part.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('(.+?)')}$`), hindi }));

function inHindi(text: string): string | undefined {
  if (Object.hasOwn(HINDI, text)) return HINDI[text];
  for (const { pattern, hindi } of PATTERNS) {
    const values = pattern.exec(text)?.slice(1);
    if (values) return hindi.replace(/\{\}/g, () => { const value = values.shift() ?? ''; return HINDI[value] ?? value; });
  }
  // Several reasons are saved as one text.
  for (let end = text.lastIndexOf('. '); end > 0; end = text.lastIndexOf('. ', end - 1)) {
    const [first, rest] = [inHindi(text.slice(0, end)), inHindi(text.slice(end + 2))];
    if (first !== undefined && rest !== undefined) return `${first.replace(/।$/, '')}। ${rest}`;
  }
  return undefined;
}

/** A note for staff in the language of the screen. Text that a person wrote stays as it is. */
export const staffText = (locale: string, text: string): string => (locale === 'hi' ? (inHindi(text) ?? text) : text);
