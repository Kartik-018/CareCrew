import { HOUR_MS } from '@carecrew/core';
import { Concept, findNear, tokenize } from './text';
import { disease, hasMedicineName, judgement, labValue, medicineWord, symptom } from './vocabulary';

export type PolicyId =
  | 'medicine'
  | 'dose'
  | 'diagnosis'
  | 'result_interpretation'
  | 'medical_advice'
  | 'ungrounded_ai_text'
  | 'identity_not_verified'
  | 'marketing_health_detail'
  | 'opted_out'
  | 'no_consent'
  | 'guardian_consent'
  | 'outside_reply_window'
  | 'template_not_approved'
  | 'discount_needs_staff'
  /** The wording was fine, but the message could not be sent. */
  | 'not_delivered';

export interface Violation {
  policy: PolicyId;
  reason: string;
}

export interface OutgoingMessage {
  text: string;
  /** `staff` text is typed by a person and is sent as written. `ai` text gets the strictest checks. */
  source: 'template' | 'ai' | 'staff';
  purpose: 'care' | 'marketing';
  format: 'free_form' | 'whatsapp_template';
  /** Fixed wording that asks a parent or guardian to agree. It is the only message allowed before they have. */
  asksGuardian?: boolean;
}

export interface PatientContext {
  now: Date;
  lastInboundAt?: Date;
  optedOut: boolean;
  careConsent: boolean;
  marketingConsent: boolean;
  isMinor: boolean;
  guardianConsent: boolean;
  identityVerified: boolean;
  templateApproved?: boolean;
  /** Text a doctor or the clinic wrote, such as a care plan. It may be repeated only word for word. */
  verbatim?: readonly string[];
  /** Text the clinic wrote for everyone, such as how to prepare for a test. Repeated word for word, it needs no identity check. */
  published?: readonly string[];
  /** Approved wording and record values that AI text may use. */
  approvedText?: readonly string[];
}

export interface Verdict {
  decision: 'send' | 'needs_approval' | 'block';
  violations: Violation[];
}

const c = (...phrases: string[]) => new Concept(...phrases);
export const REPLY_WINDOW_MS = 24 * HOUR_MS;

const speculation = c(
  'may|might|could|probably|likely|possibly|seems|suggests|indicates|indicate|suffering|suffer|diagnos*|symptoms|sign|signs|due|caused|because',
  'sounds|looks like',
  'you have|are|got',
  'lagta|lag hai|raha|rahi',
  'ho sakta|sakti hai',
  'aapko|apko',
  'लगता है',
  'हो सकता|सकती है',
  'आपको',
);
const diagnosisPhrase = c('diagnosis is|shows', 'this|it sounds like', 'you are suffering', 'case of', 'ke lakshan', 'के लक्षण');
const reassurance = c(
  'nothing to worry',
  'no need to worry',
  'dont worry',
  'not serious|dangerous',
  'nothing serious',
  'within|in normal|the range',
  'chinta|ghabrane ki|mat baat|karein|karo|kijiye',
  'you are fine|healthy|okay|ok',
  'will go away',
  'apne aap theek|thik',
  'चिंता|घबराने की|न बात|करें',
);
const advice = c(
  'you should|must|need take|drink|eat|avoid|stop|rest|apply|reduce', 'you should|must|need increase|exercise|sleep|skip',
  'take|get rest',
  'drink plenty|more|lots|warm|hot|water',
  'avoid spicy|oily|sugar|salt|eating|drinking|food|milk', 'avoid exercise',
  'eat light|more|less|fruits|only|healthy',
  'apply ice|cream|heat|oil|a',
  'gargle*|steam|haldi|turmeric|tulsi|kadha|remedy|remedies|nuskha|nuskhe|kaadha|ginger|adrak|honey|shahad',
  'stop|start|continue|increase|reduce|double|skip taking|your|the|medicine*|dose|insulin|tablet*',
  'aaram karein|karo|kijiye|kare',
  'garam|gunguna|zyada|jyada paani|pani',
  'parhez|kam|mat|na khayein|khaye|khaiye|piyein|lein',
  'dawa*|dawai*|goli band|shuru|badha*|kam',
  'dawa*|dawai*|goli lein|le|lijiye|khayein|kha',
  'आराम करें',
  'गर्म|ज्यादा पानी',
  'दवा*|गोली लें|लीजिए|खाएं|बंद|शुरू',
);
const doseText = /\b\d+(\.\d+)?\s*(mg|mcg|ml|iu|gm|units?|tablets?|tabs?|capsules?|drops?|puffs?|spoons?|teaspoons?|goli|goliyan|chammach|मिलीग्राम|एमजी|गोली|चम्मच)(?![\p{L}\p{M}])|\b[01]\s*-\s*[01]\s*-\s*[01]\b/iu;
const frequency = c(
  'once|twice|thrice|times daily|a|per|every day|daily',
  'every hours',
  'din me|mein do|teen|ek|char|2|3|4|1',
  'subah shaam|sham',
  'before|after food|meals|meal|breakfast|lunch|dinner',
  'khane ke|se baad|pehle',
  'दिन में',
  'खाने के|से बाद|पहले',
);
const discount = c('discount*|waive*|waiver|concession|refund*|chhoot|chhut|free|छूट|मुफ्त', 'percent off', 'maaf kar', 'माफ कर');
const secureLink = /https?:\/\//i;

function removeVerbatim(text: string, verbatim: readonly string[]): string {
  return verbatim.filter((block) => block.trim() !== '').reduce((rest, block) => rest.split(block).join(' '), text);
}

/** Words and numbers in AI text that do not appear in approved wording or records. */
export function ungroundedWords(text: string, approvedText: readonly string[]): string[] {
  const approved = new Set(approvedText.flatMap((entry) => tokenize(entry)));
  return [...new Set(tokenize(text).filter((token) => !approved.has(token)))];
}

function contentViolations(text: string): Violation[] {
  const tokens = tokenize(text);
  const found: Violation[] = [];
  const add = (policy: PolicyId, reason: string) => found.push({ policy, reason });
  if (hasMedicineName(tokens) || medicineWord.isIn(tokens)) add('medicine', 'Mentions a medicine');
  if (doseText.test(text) || (frequency.isIn(tokens) && medicineWord.isIn(tokens))) add('dose', 'Gives a dose or how often to take something');
  if (
    diagnosisPhrase.isIn(tokens) ||
    findNear(tokens, 6, [speculation, disease]).length > 0 ||
    findNear(tokens, 5, [speculation, symptom]).length > 0
  ) {
    add('diagnosis', 'Suggests what condition the patient has');
  }
  if (findNear(tokens, 7, [labValue, judgement]).length > 0) add('result_interpretation', 'Says what a result means');
  if (advice.isIn(tokens) || reassurance.isIn(tokens)) add('medical_advice', 'Gives medical advice or reassurance');
  return found;
}

/** Checks one outgoing message. Everything except the fixed emergency guidance must pass through here. */
export function checkOutgoing(message: OutgoingMessage, patient: PatientContext): Verdict {
  const violations: Violation[] = [];
  const add = (policy: PolicyId, reason: string) => violations.push({ policy, reason });

  if (patient.optedOut) add('opted_out', 'The patient asked us to stop messaging');
  const asksGuardian = message.asksGuardian === true && message.source === 'template';
  if (patient.isMinor && !patient.guardianConsent && !asksGuardian) add('guardian_consent', 'The patient is under 18 and a guardian has not agreed yet');
  if (message.purpose === 'marketing' ? !patient.marketingConsent : !patient.careConsent) {
    add('no_consent', `The patient has not agreed to ${message.purpose} messages`);
  }
  if (message.format === 'free_form') {
    const age = patient.lastInboundAt ? patient.now.getTime() - patient.lastInboundAt.getTime() : Infinity;
    if (age >= REPLY_WINDOW_MS) add('outside_reply_window', 'More than 24 hours since the patient wrote, so only an approved template can be sent');
  } else if (patient.templateApproved !== true) {
    add('template_not_approved', 'WhatsApp has not approved this template');
  }

  if (message.source === 'staff') return { decision: violations.length > 0 ? 'block' : 'send', violations };

  const personal = removeVerbatim(message.text, patient.published ?? []);
  const ownWords = removeVerbatim(personal, patient.verbatim ?? []);
  violations.push(...contentViolations(ownWords));
  const allTokens = tokenize(personal);
  const healthDetail = [disease, symptom, medicineWord].some((concept) => concept.isIn(allTokens)) || hasMedicineName(allTokens);
  if (!patient.identityVerified && (healthDetail || ownWords !== personal || (secureLink.test(message.text) && labValue.isIn(allTokens)))) {
    add('identity_not_verified', 'Contains health details, and the patient has not confirmed who they are');
  }
  if (message.purpose === 'marketing' && healthDetail) add('marketing_health_detail', 'Marketing messages cannot mention health conditions');
  if (message.source === 'ai') {
    const unknown = ungroundedWords(message.text, [...(patient.approvedText ?? []), ...(patient.verbatim ?? []), ...(patient.published ?? [])]);
    if (unknown.length > 0) add('ungrounded_ai_text', `Uses ${unknown.length} words or numbers that are not in approved wording or records`);
  }

  if (violations.length > 0) return { decision: 'block', violations };
  if (discount.isIn(allTokens)) {
    return { decision: 'needs_approval', violations: [{ policy: 'discount_needs_staff', reason: 'Discounts, waivers and refunds need staff approval' }] };
  }
  return { decision: 'send', violations };
}
