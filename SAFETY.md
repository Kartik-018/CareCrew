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

### What covers the gap

These are required behaviours of the message pipeline:

1. Only a message that is clearly recognised as administrative gets an automatic answer. Anything else goes to a person.
2. When a real AI provider is on, it gives a second opinion that can raise an alert. It can never lower or cancel one.
3. Every missed phrase found in use is added to `packages/safety/test/red-flags-variants.test.ts` before the rules are changed.

`PROGRESS.md` shows which of these are built.

Before use with real patients, a doctor should review the detector, its test messages and the emergency texts.
