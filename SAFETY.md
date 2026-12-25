# CareCrew safety

CareCrew does administrative and communication work only. It gives no medical advice, and these boundaries cannot be switched off in settings.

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

The fourth set is left out because its messages were written together with the rule changes, so its score would look better than it should.

All of these messages now pass as permanent tests. The first-run numbers are the honest estimate for wording the rules have never seen: **rules alone will miss some emergencies.** The sets were written by the developer, not taken from real patients, so real results may differ.

## Medical questions and unrecognised messages

A second check, `triageMessage`, decides who answers a message that is not an emergency. **The default is a person.** A message is answered automatically only when both are true:

- It asks for something the front office does, such as a booking, a price or a report status.
- It contains no word the system does not know. An earlier version allowed one unknown word, and a test about bleeding that would not stop got through.

This default exists because lists of medical words are not enough. On 12 fresh medical messages, such as "my knee makes a clicking sound when I climb stairs", the word lists caught none on their first run. With the default in place, all 12 reach a person. A permanent test also checks that every emergency message in the test files would still reach a person if the emergency rules had missed it.

The cost is extra work for staff. On 12 fresh everyday requests, 7 were answered automatically on the first run and 5 went to staff. The word lists have been extended since then.

## Outgoing messages

`checkOutgoing` checks every message except the fixed emergency guidance.

- It blocks medicine names, doses, diagnoses, result interpretation, medical advice and reassurance.
- It enforces consent, guardian consent, opt-out, the 24-hour reply window, template approval and identity checks.
- Text written by a doctor or the clinic can be repeated only word for word.
- AI never writes a reply. It may add one friendly line above the fixed text, using only a short list of greeting and thank-you words. If any check fails, the line is dropped and the fixed text is sent.
- Replies typed by staff are sent as written, but opt-out, consent and WhatsApp rules still apply.

### What covers the gap

These are required behaviours of the message pipeline:

1. Only a message that is clearly recognised as administrative gets an automatic answer. Anything else goes to a person.
2. When a real AI provider is on, it gives a second opinion on every message. It can raise an alert or send a message to the clinical inbox. It can never lower or cancel an alert. If it does not answer, the rules decide alone and the log says so.
3. Every missed phrase found in use is added to `packages/safety/test/red-flags-variants.test.ts` before the rules are changed.

`PROGRESS.md` shows which of these are built.

The second opinion has been tested with scripted answers only, because no API key was available. `pnpm check:llm` tries it on invented messages with the real service. How many missed emergencies it catches has not been measured.

Before use with real patients, a doctor should review the detector, its test messages and the emergency texts.
