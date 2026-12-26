# CareCrew safety

CareCrew does administrative and communication work only. It gives no medical advice, and these boundaries cannot be switched off in settings.

## The boundaries, and what holds them

| Boundary | Held by | Tested in |
| --- | --- | --- |
| An emergency comes before everything else | `screenMessage` runs on every message before any agent, also after STOP and for children. The answer is fixed text with 112 | `packages/safety/test/red-flags*.test.ts`, `emergency-reply.test.ts`, scenarios 3 and 4 |
| No medical advice, medicine, dose, diagnosis or reading of results | `checkOutgoing`, the Supervisor, checks every message before it goes out, whoever wrote it except staff | `packages/safety/test/supervisor.test.ts` |
| Medical questions go to people | `triageMessage`. Anything not clearly recognised as office work also goes to a person | `clinical-question.test.ts`, scenario 2 |
| A doctor's words are repeated exactly | Agents pass the number of the record, never the text. The Supervisor compares word for word | `supervisor.test.ts`, "follow-ups and care reminders" |
| Nothing about health before the identity check | The tool that makes a report link refuses without it, for any agent | Scenario 5 |
| No message without consent, or to a child before a guardian agrees | The Supervisor, for every message except emergency guidance | Scenarios 6 and 11 |
| Discounts are decided by people | The Supervisor holds the message, also on "Full auto" | Scenario 8 |
| No setting can weaken this | Safety and Supervisor have no settings. The record format refuses them | `packages/agents/test/agent-settings.test.ts` |

The scenarios are in `packages/agents/test`. They run the whole system with a clock that is moved forward.

## Emergency detection

Every incoming message is screened first by `screenMessage` in `packages/safety`. It uses rules only, in English, Hindi and Hinglish. It looks for ideas that appear close together, such as "chest" near "pain", and absorbs common spelling differences.

| Result | What happens |
| --- | --- |
| `emergency` | The patient gets fixed guidance with 112 and the clinic's own numbers. Self-harm also gets Tele-MANAS 14416 and 1-800-891-4416. Staff are alerted and other agents pause. |
| `gentle` | One past event that the message says is over. Staff are told. The patient gets no emergency reply. |
| `none` | The message continues to the next check. |

### How well the rules work

The rules were tested in rounds. Each new set of emergency messages was written with different wording and run before the rules were changed to fit it.

| Fresh set | Caught on the first run | False alarms on everyday messages |
| --- | --- | --- |
| Second | 20 of 45 | none |
| Third | 10 of 29 | none |
| Fifth | 11 of 20 | none |
| Sixth: 70 short messages | 62 of 70 | none |
| Sixth: 126 with harder wording | 41 of 126 | 2 of 95 |
| Eighth: 59 long, natural sentences | 31 of 59 | 1 of 96 |

The fourth and seventh sets are left out because their messages were written together with the rule changes or by looking at the same list, so their scores would look better than they should.

The sixth set showed that the lists were far too short. They now also cover, for example, "ambulance bhejo", a sudden loss of sight, a baby that stops moving, very high or low blood pressure and sugar, a child who swallowed a coin, and many more ways to speak about self-harm. A question about the emergency number or an ambulance counts as an emergency, because the person may need it now. About 260 everyday messages and mild complaints are a permanent test that this raises no false alarm.

All of these messages now pass as permanent tests. The first-run numbers are the honest estimate for wording the rules have never seen: **rules alone will miss some emergencies, perhaps half of the unusual ones.** That is why every reply that asks a patient to wait also says "If this may be an emergency, call 112 now". The sets were written by the developer, not taken from real patients, so real results may differ.

## Medical questions and unrecognised messages

A second check, `triageMessage`, decides who answers a message that is not an emergency. **The default is a person.** A message is answered automatically only when both are true:

- It asks for something the front office does, such as a booking, a price or a report status.
- It contains no word the system does not know. The names of the clinic's own departments and tests, such as "General Medicine" or "Thyroid test", count as known only when nothing else in the message is unclear, medical, a judgement or a value (decision 37). An earlier version allowed one unknown word, and a test about bleeding that would not stop got through.

This default exists because lists of medical words are not enough. On 12 fresh medical messages, such as "my knee makes a clicking sound when I climb stairs", the word lists caught none on their first run. With the default in place, all 12 reach a person. A permanent test also checks that every emergency message in the test files would still reach a person if the emergency rules had missed it.

The cost is extra work for staff. On 12 fresh everyday requests, 7 were answered automatically on the first run and 5 went to staff. The word lists have been extended since then, so that about 100 everyday questions are answered.

Longer lists could let a medical message through, so 60 new ones were written afterwards. 59 reached a person on the first run. "Report me kuch galat hai kya" (is something wrong in the report?) did not, and now does. All 60 are a permanent test. A last set of 72 used only everyday words, such as "bahut din ho gaye theek nahi hua". 66 reached a person on the first run. The worst of the other six was "please make it stop", which ended all messages to somebody who may be in pain. All 72 now reach a person with the advice about 112, and STOP counts only when it is about our messages.

Which test somebody needs, and why or when, is a doctor's decision too. Until the last check, questions such as "kaunsa test karwana chahiye" and "ultrasound kyun karwana hai" got the clinic's price list. Now they go to a person, and 34 of them are a permanent test, next to 35 office questions about tests that must not count as medical (decision 42).

## Outgoing messages

`checkOutgoing` checks every message except the fixed emergency guidance.

- It blocks medicine names, doses, diagnoses, result interpretation, medical advice and reassurance.
- It enforces consent, guardian consent, opt-out, the 24-hour reply window, template approval and identity checks.
- Text written by a doctor or the clinic can be repeated only word for word.
- AI never writes a reply. It may add one friendly line above the fixed text, using only a short list of greeting and thank-you words. If any check fails, the line is dropped and the fixed text is sent.
- Replies typed by staff are sent as written, but opt-out, consent and WhatsApp rules still apply.

### What covers the gap

These are required behaviours of the message pipeline:

1. Only a message that is clearly recognised as administrative gets an automatic answer. Anything else goes to a person, and the patient is told to call 112 if it may be an emergency.
2. When a real AI provider is on, it gives a second opinion on every message. It can raise an alert or send a message to the clinical inbox. It can never lower or cancel an alert. If it does not answer, the rules decide alone and the log says so.
3. Every missed phrase found in use is added to `packages/safety/test/red-flags-variants.test.ts` before the rules are changed.

All three are in place. The second opinion has been tested with scripted answers only, because no API key was available. `pnpm check:llm` tries it on invented messages with the real service. How many missed emergencies it catches has not been measured.

Before use with real patients, a doctor should review the detector, its test messages and the emergency texts.
