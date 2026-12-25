# Decisions

Newest last. Each entry says what was chosen and why.

## 1. TypeScript 6.0, not 7
TypeScript 7 is the latest release, but `typescript-eslint` and `eslint-config-next` currently accept versions below 6.1 only. Type-aware linting matters more here than the newer compiler.

## 2. Node.js 22 LTS
It is an LTS line, it is already installed on the development computer, and every chosen package supports it.

## 3. PGlite for local database tests, Docker as an option
Docker's engine is not always running on the development computer. PGlite runs Postgres inside Node, so the store tests need nothing else installed. The compose file still provides a full Postgres.

## 4. A separate database port
Port 5432 is taken by another Postgres on the development computer. The compose file will publish CareCrew's database on a different port so the two never clash.

## 5. Better Auth for staff sign-in
It is self-hostable, supports email and password with reset, and allows a custom adapter. That lets sign-in use the same store interface in demo mode and on Postgres.

## 6. Rules first, AI second
Emergency detection, clinical routing and the Supervisor use rules only. The AI provider can improve understanding and wording, but its output is checked like any other draft.

## 7. pnpm 11, not 12
pnpm 12 does not start through the Corepack version that ships with Node.js 22.21. pnpm 11.29.1 does, so a fresh computer needs only Node.js and `corepack enable`.

## 8. `pnpm run setup` and `pnpm run doctor`
`pnpm setup` and `pnpm doctor` are built-in pnpm commands, and the built-in `pnpm setup` changes the computer's PATH. The project scripts keep the names from the brief but must be called with `run`.

## 9. SMTP for email and MSG91 for SMS
SMTP works with any email provider, so the clinic is not tied to one. MSG91 is an Indian SMS provider, which suits India's sender and template registration rules.

## 10. Unrecognised messages go to a person
Tests with fresh wording showed that keyword rules miss some emergencies (numbers in `SAFETY.md`). So the pipeline answers automatically only when it clearly recognises an administrative request. The AI provider may raise an emergency alert that the rules missed, but can never cancel one.

## 11. AI text is limited to approved words
Lists of forbidden words cannot catch every way of giving medical advice. AI-written text is therefore checked against approved wording and clinic records, and one unknown word or number blocks it. The fixed template is sent instead, so the patient still gets an answer.

## 12. A blocked reply always reaches staff
If the Supervisor blocks an agent's message, the pipeline creates a front-desk item with the reason. The only exceptions are patients who must not be contacted: opted out, no consent, or a minor without guardian consent.

## 13. Care consent on first contact
When a patient writes first, a care consent record is created with the clinic's consent text, so the clinic can answer. Marketing always needs a separate yes. A withdrawal wins over a yes recorded at the same moment. A lawyer should confirm this approach before real patients use it.

## 14. Who sees medical questions
Doctors see their own patients. A question from a patient who has no doctor yet is shown to every doctor and nurse, because otherwise nobody would answer it. Reception and billing see that a medical message exists, but not its text. An open emergency is shown in full to every role, because whoever sees it first must be able to call the patient.

## 15. The next open times instead of a dead end
If a doctor has no time when the patient asked, the Scheduler offers the next open times within a week. This also keeps the demo working on Sundays and holidays.
