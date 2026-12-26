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

## 16. Identity check: SMS code, then date of birth

A code sent by SMS proves who holds the phone, separately from the chat. The date of birth proves that it is the patient and not someone else using that phone. Three wrong answers in total, even across new codes, lock the check for 24 hours and staff take over. A patient with no date of birth on record always goes to staff.

A confirmed chat stays open for health information for 30 minutes. The phone itself counts as confirmed for 180 days, and only for care reminders a doctor wrote. Without that, a patient would need a code for every daily reminder. Until a phone is confirmed, the reminder says only that the doctor left a note.

## 17. Private links hold a random secret, and only its fingerprint is stored

Report, registration and payment links carry 24 random bytes. The database keeps a keyed fingerprint, so a copy of the database opens nothing. Links work for one purpose and expire (reports 24 hours, forms and payments 7 days). Unknown, expired and wrong-purpose links all show the same page. A report counts as viewed when the file is opened, not the page, because chat apps load pages to make previews.

## 18. Agents quote records by id, never by text

When an agent repeats a doctor's note or the clinic's instructions, it passes the record's id and the Supervisor step reads the text itself. An agent, or a faulty AI answer, cannot label its own words as the doctor's.

## 19. Children booked by a parent

If a parent writes for the first time and books for a child, their record becomes the child's, with the parent as guardian. Nothing is sent until the guardian agrees with an SMS code, except the request to agree and emergency guidance. If the parent is already a patient, staff add the child, because one phone then belongs to two patients. Automatic handling of several patients on one phone can come later.

## 20. A review request is part of the reply to a good rating

It goes only to a patient who has just answered the feedback question with 4 or 5, inside the chat they wrote in, and never mentions health. It is treated as care communication, not marketing.

## 21. A screen that refreshes itself is one view in the audit log

Open screens reload every 10 seconds. Recording each reload would bury the real entries, so the same person seeing the same thing again within 10 minutes counts as one view. Badges and task counts are plain numbers and are not recorded. Changes, messages, refused attempts and opened files are always recorded.

## 22. One AI call per message, and what it may change

With a real AI provider on, each message that the rules did not call an emergency is read once by the AI. It fills in a small form and never writes a reply. The answer can only do this:

- **Raise an alert.** It cannot lower or cancel one, and an emergency found by the rules does not wait for it.
- **Send a message to the clinical inbox** that the rules would have answered.
- **Name a simple request** that the rules did not understand, such as asking for the address. The patient gets the normal fixed reply, and a person still receives the message. Requests that cancel, change or stop something are never taken from the AI alone.
- **Add a friendly line above the fixed reply**, using only a short list of thank-you and greeting words. The reply below it never changes, so the AI cannot alter a time, price or name. An AI that rewrote whole replies would sound warmer, but one changed word could turn "not confirmed" into "confirmed".

If the AI is slow (8 seconds, tried twice), refuses or fails, the rules decide alone and the log says so.

## 23. Claude Opus 5.6 by default, and what is sent to it

`ANTHROPIC_MODEL` can be changed in `.env`. A smaller model costs less, but the AI is there to notice emergencies, so the default is the strongest Opus. Names, phone numbers, dates and links are masked first, and codes and dates of birth are removed. The health text itself is sent, because that is what must be read.

This model keeps requests for 30 days. A clinic with a zero data retention agreement must use `claude-opus-5-5`. If the model declines a message, the API asks another Claude model in the same call.

The second opinion also runs for patients who have opted out and for children whose guardian has not agreed yet, because an emergency matters more than the wait. The clinic's lawyer should confirm this before real use.

## 24. What agent settings do

If an agent is off, outside its working hours, or the patient writes in a language it does not use, a person gets the message. Nothing is left unanswered. Planned messages, such as reminders, still go out outside working hours, because a late reminder is no use. If the patient's language is off, they use the agent's first language.

| Autonomy | What goes out without approval |
| --- | --- |
| Draft only | Nothing |
| Auto-send safe messages | Everything except private links, bills and claim status |
| Full auto | Everything the Supervisor allows. Discounts always need approval |

Safety and Supervisor have no settings at all, and the record format rejects any limit on them.

## 25. New template wording waits for approval

An edited template keeps its old wording in use until WhatsApp approves the new one, so reminders never stop. New wording is checked first: each value must appear once, never at the start, at the end or next to another value (WhatsApp rejects those), and the Supervisor must accept the words.

## 26. Erasing a patient, and keeping what the law needs

When a patient asks for erasure, the administrator sees whether anything is still open and when the record was last used. There are two choices:

- **Erase now** removes messages, visits, reports, files, notes, feedback and log entries. Bills stay for the accounts and consents stay as proof, both without a name.
- **Keep until a date, then erase** stops all messages at once, and the nightly clean-up erases the record on that day. The suggested day is three years after the last visit, or one year after the last contact, whichever is later.

A record with a booked visit or an unpaid bill is never erased, by hand or automatically. The one-year minimum comes from rule 8(3) of the Digital Personal Data Protection Rules, 2025, which applies from 13 May 2027. The three years follow the medical council's rule for hospital records and are a suggestion only. The clinic's lawyer should confirm both.

## 27. WhatsApp cost estimates

Since 1 October 2026 WhatsApp also charges for replies, after 1,000 free ones a month for each number. The default rates (template and reply ₹0.115, marketing ₹0.8631, before tax) come from several published reports, not from Meta's own rate card, which could not be opened without an account. They can be changed in Settings and are only used for estimates.

## 28. Restoring a backup never undoes a promise to a patient

A backup is one encrypted file for one clinic, and only that clinic can open it with the same `ENCRYPTION_KEY`. A restore replaces the clinic in a single step or changes nothing. These things survive it:

- Patients erased after the backup stay erased.
- STOP, and a hold on a record, stay in force.
- Consent records and the audit log are joined with the current ones, never replaced.
- Staff accounts stay as they are now, so an old backup cannot give someone their access back.
- Messages that were waiting in the backup are not sent if their time has passed.

"Start again" in Settings works the same way for the demo: a fresh clinic is built first and then swapped in.

## 29. Set-up uses the same forms as Settings

The set-up page is a list of steps that opens the same forms as the Settings, Knowledge, Agents and Privacy pages. Two sets of forms would drift apart, and a clinic can stop halfway and carry on later.

## 30. PostgreSQL: a role that sees one clinic, and a column type that refuses plain text

- **Row-level security uses its own role.** Database owners, and the main users of some hosts, skip these rules. So every clinic query switches to `carecrew_app` first, which owns nothing. The job queue and the list of clinics work across clinics and stay with the owner.
- **The type `sealed` only accepts encrypted values.** If new code forgets to encrypt a name, saving fails instead of leaking.
- **WhatsApp message ids are encrypted too**, because they contain the phone number.
- **There are no foreign keys.** All three stores must behave the same, and erasing or restoring a clinic removes records in any order. The rules in `packages/office` and `packages/agents` keep the links valid.
- **Migrations run as a separate step** (`pnpm db:migrate`), so two servers never change the tables at the same time. The app does not start on old tables.

## 31. Staff sign-in: the clinic's staff list decides

Better Auth keeps passwords and sessions (`packages/auth`). It never decides who may do what: the clinic's staff list is read on every request, so a new role or a blocked person takes effect at once.

- **Only an administrator adds people.** There is no sign-up page. The person gets a link to choose a password, which works once, for 3 days. While no email service is connected, the link is shown to the administrator to hand over.
- **A changed email address starts afresh.** The old address may have belonged to a stranger, so its password, sessions and links stop working, and the new address gets a link.
- **Sessions last 12 hours and are not extended**, because clinic desks share computers.
- **Guessing is limited** to 8 tries for each person and 40 for each network address in 15 minutes. The answers never show whether an address has an account.
- **Links are stored as fingerprints and passwords as scrypt hashes.** Staff names and email addresses are plain text in the sign-in tables, because Better Auth searches by them. Patient data is never kept there.
- **Google sign-in is optional** (`GOOGLE_CLIENT_ID`) and works only for people on the staff list.
- **Better Auth runs without database transactions.** A new session looks up the staff list on a second connection. Waiting for that inside a transaction stopped everything in a test.
- **In the demo**, one click signs in as any role, all accounts share a published password, and staff emails appear on the Demo inbox page. None of this exists when `DEMO_MODE=false`.

## 32. A real clinic never shares the app with the demo

- **`pnpm clinic:create` makes a real clinic** with its first administrator and prints a link to choose a password. It works only with `DEMO_MODE=false`. There is no public sign-up page, because each installation belongs to one business.
- **The app refuses to start as a real clinic while the demo clinics are still in its data.** Their staff share a published password, and their planned reminders would go out over the real WhatsApp number. `pnpm demo:remove` takes them out.
- **A new clinic starts without opening hours and doctors**, so the agents cannot promise a visit before the set-up is done. Emergency help works from the first message. Templates start as drafts until WhatsApp approves them.
- **Only one program can use the encrypted demo file.** A lock beside it (`store.lock`) stops a command from overwriting what the running app saves. A lock left by a crash ends after 45 seconds.

## 33. WhatsApp: no message is lost, and nobody needs a visible number

- **A message is saved before WhatsApp gets its answer.** A job then watches it. If the work stops halfway, for example in a restart, the message is checked for danger again after two minutes and given to a person. It is not answered a second time, because part of an answer may have gone out.
- **People can hide their number on WhatsApp.** They then have only a WhatsApp id. CareCrew answers them, asks for the number with WhatsApp's own button, and asks again in an emergency so that staff can call. A number from any other shared contact is ignored, because it can belong to someone else.
- **If a shared number already belongs to another patient, staff decide.** Joining two records by mistake could show one person's reports to another.
- **A changed number is never saved automatically**, and the old one is no longer trusted for private reminders. It may soon belong to a stranger.
- **Agents do not open voice messages and files.** The patient is asked to write, is told to call 112 in an emergency, and the front desk gets a task. The words under a photo are screened like any other message.
- **A message that did not arrive becomes a front-desk task.** A visit reminder is sent by SMS instead, if SMS is set up. Emergency guidance that did not arrive shows on the alert.
- **Busy errors are tried again** twice at once, and later by the job queue. Errors that cannot change, such as a blocked number, go to staff at once.

## 34. Connecting real services

Every service switches with `.env` alone, and each one works without the others.

- **One WhatsApp number belongs to one clinic.** If an installation has several clinics, `WHATSAPP_CLINIC_ID` says which. The other clinics cannot send by accident through that number.
- **In demo mode with real keys, invented people stay invented.** Test numbers and `.example` addresses go to the simulator and the demo inbox. Only a real person who writes to the number gets a real answer.
- **New template wording gets a new name** (`appointment_reminder_v2`), so the approved wording stays in use while WhatsApp looks at the new one. Templates are sent only when a manager asks for it, on the Templates page or with `pnpm templates:sync`. CareCrew reads the decisions when WhatsApp reports them, and once a day.
- **WhatsApp has no code for Hinglish**, so that wording is registered as Hindi with "hinglish" in its name.
- **SMS is only used for codes and visit reminders.** Indian rules need every SMS wording to be registered, so CareCrew never sends free text by SMS.
- **Email needs an encrypted connection.** If the mail server does not offer one, nothing is sent.
- **Payments are an interface, not a promise.** The demo has a pretend payment. A real clinic without a payment service shows the amount and asks the patient to pay at the clinic. A bill can only be marked paid by staff, or later by a payment service that confirms the exact amount.
- **The live checks are separate commands** (`pnpm check:whatsapp`, `check:email`, `check:sms`, `check:llm`). They are never part of the tests, and they send something only with `--to`.
- **An old demo file never stops the demo.** If a new version cannot read it, it is kept under another name and the demo starts fresh. A real clinic's file stops the app instead, because starting empty would hide the data.

## 35. Hosting and protection on the internet

**DigitalOcean App Platform in Bangalore is the recommended host** (`.do/app.yaml`). It runs the app, the worker and a managed PostgreSQL in India, needs no server care, and is set up in the browser. Other hosts were less suitable on 26 December 2026: Fly.io lists no managed PostgreSQL in Mumbai, and Render and Railway have no region in India. Nothing in the code depends on this choice. Any host that runs a Docker image works.

- **One image for everything.** The web app, the worker and the commands start from the same Docker image, so they are always the same version. The tables are updated in a separate step before a new version starts.
- **The database connection is always encrypted and checked**, unless the database is on the same computer or Docker network. A weaker setting in `DATABASE_URL`, such as `sslmode=no-verify`, has no effect. A real clinic's `APP_URL` must start with `https://`.
- **Only scripts from our own server run in the browser.** Every page has a new random number that its scripts must carry. Text from a patient can therefore never become a program.
- **Private links have a limit** of 240 page views and 40 changes a minute for each connection. It is high, because many phones in India share one address. The links themselves cannot be guessed. Sign-in has its own, stricter limit (decision 31).
- **`CLIENT_ADDRESS_HEADER` says where the visitor's address is.** On DigitalOcean the usual header holds the host's own address. With it, all visitors would share one limit, and one person's wrong passwords would lock everyone out.
- **The health check says "late" when planned work is more than 10 minutes behind.** That is how a stopped worker is noticed. It does not count as a failure, because restarting the web app would not help.
- **Wrong settings stop the app when it starts**, with a list of what to fix. The first patient never sees them.
- **The log and the error reports never repeat an error's own text**, because it can contain what a patient wrote. They say what kind of error it was and where in the code. The exceptions are a few messages written for the person who runs CareCrew. Next.js prints whole errors itself, and the error of a failed query holds the values that were being saved, so the web app shortens those too. The code of the database or network error is kept.
- **WhatsApp is asked to keep messages in India.** `pnpm whatsapp:connect` does this before it registers the clinic's number, because WhatsApp does not allow it afterwards.

## 36. Set-up, doctor and moving a clinic

- **`pnpm run setup` does not start a database.** The demo needs none, and starting programs on someone's computer without asking is a surprise. `docker compose up` starts one in Docker. If `.env` names a PostgreSQL database, set-up makes the tables and adds the demo.
- **`pnpm run doctor` never changes anything.** It opens the data only to check it. The first half uses Node.js alone, so it also works before the packages are installed.
- **`pnpm data:import` puts a clinic back or moves it to another server.** It follows decision 28, and it replaces a clinic only after a "yes" or with `--yes`. Passwords are not in a backup. On a new server the first administrator gets a link, and then invites the others.
- **A backup never crosses between the demo and a real clinic**, in either direction (decision 32).
- **A `pglite:` folder now has the same lock as the demo file**, because two programs writing to it would damage it.
- **A wrong `ENCRYPTION_KEY` has its own message.** It is the mistake most likely to look like lost data.

## 37. Everyday questions, and names that hold a health word

About 100 ordinary messages were sent to the demo clinics with the rules alone. Too many went to staff, such as "Good morning", "When is my appointment?" and "Where is the clinic?". They are answered now, and the list is a test (`packages/agents/test/everyday-questions.test.ts`).

- **The clinic's own names count as known words**: departments such as "General Medicine", and tests and packages such as "Thyroid test". They are hidden only when nothing else in the message is unclear, medical, a judgement or a value. "Thyroid test price" gets the price. "My thyroid test is high", "thyroid" alone and "give me general medicine" still go to a doctor.
- **The Supervisor lets a department or a test name through only in a message that quotes the clinic's record of it.** Before, it stopped our own list of doctors, because "General Medicine" holds the word "medicine".
- **"Yes" and "ok" answer whoever wrote last.** After a message from staff they go to staff. After "Your report is ready" they ask for the report. Otherwise they need no answer from a person.
- **"Yes" and "no" in one message are never guessed.** A person reads it.
- **A question about cancelling never cancels.** "Is my appointment cancelled?" and "cancellation charges" are questions.
- **A test the clinic has not written about goes to staff**, because a list of other tests would not answer the question.
- **The past week in the demo is played through the real agents** when the demo starts, so its figures, chats and logs are genuine.

## 38. Private links open in the patient's language

- The report, form and payment pages open in Hindi for a patient who writes in Hindi, because agreeing to a consent text you cannot read is not consent. Hinglish uses English letters, so those patients get the English page.
- The order is: the language chosen at the top of the page, then the patient's language, then the browser's.
- A link that has ended does not use the patient's language, so it says nothing about anybody.

## 39. Building blocks, motion and speed

- **Dialogs, lists and menus are the browser's own elements with Tailwind styles, without shadcn/ui.** They work with a keyboard and a screen reader without extra code, and there is less to keep up to date.
- **Movement is plain CSS, without Framer Motion.** The brief asks for subtle motion only. New messages and agent steps slide in, a menu icon pulses while its page loads, and nothing moves for people who asked their device for less motion. This saves phones a library.
- **Our fonts arrive late on a slow connection, so the device's own fonts are shown first, in the same size.** Before this, text moved when they arrived.
- **Measured on 2026-12-26** for 12 pages, on a phone screen with a processor 4 times slower than the test computer, 4G at 1.6 Mbit/s and nothing saved from before: the main content shows after 0.9 to 1.2 seconds (good is below 2.5), and nothing on the page moves (good is below 0.1).

## 40. A clinic with years of data

Screens refresh every few seconds, so they must not read everything each time. With a year of invented data (3,000 patients, 36,000 messages, 11,600 visits, 42,000 audit entries) on PostgreSQL, the inbox was 4.7 MB and pages took up to 1.4 seconds on a fast computer. Now the inbox is 0.14 MB and no page takes more than about 0.2 seconds.

- **The store can ask for a list of ids and for a range of times**, but only on fields that are not encrypted. A test runs the same questions on every kind of storage.
- **Work that waits for a person is always shown in full**: open tasks, emergencies, unpaid bills, claims at the insurer, reports to add, and complaints. Of finished records, a list shows the latest 100 and says so. The inbox shows 50 chats and has "Show older".
- **Finding a patient by name still reads every patient**, because names are encrypted. It takes about 0.1 seconds for 3,000 patients.
- **The no-show figure covers the last 30 days**, not all time, so that a manager can see whether it gets better.

## 41. A last check with new messages

About 800 messages that nobody had tried before were sent through the rules at the end. This changed these things:

- **Every reply that asks a patient to wait also says "If this may be an emergency, call 112 now."** The rules missed many unusual emergencies (figures in `SAFETY.md`). All of them reached a person, but the patient was not told what to do in the meantime. The rules now know far more, and this line covers the rest.
- **Only a clear request cancels a visit.** "Meri report nahi aa rahi" and "doctor nahi aa rahe kya" used to cancel it, because "nahi aa" was read as "I am not coming". Now "I can't come" gets new times and "reply CANCEL if you do not need the visit any more". A clinic keeps more visits this way.
- **With two visits, the patient says which one.** "Cancel" used to take the nearest visit, even when the message named the other doctor. A doctor or a day in the message now decides, and without one the crew lists the visits and asks.
- **Answers are read as people write them**: "first one", "2 wala", "koi aur time", "skin" after "Which doctor?", and "make it 7 pm" for the day that was talked about.
- **A draft that waits for approval no longer means silence.** The patient hears that a person will reply. With "Draft only" still nothing is sent.
- **A message of emoji only is read as words**: 👍 is "ok" and 🙏 is "thanks", so they make no work for staff. A crying face goes to a person.
- **"Do you take UPI?" is answered from the clinic's own entry about payment.** Without one, staff answer.
- **"I have paid" never gets a payment link.** If a bill is still open, staff check it. Broken links, receipts and questions about a bill go to staff with the reason.

## 42. Tests, packages and home collection

The demo diagnostic centre was tried with everyday questions too. This changed these things:

- **A test, a package or a sample collection is not a visit to a doctor.** "Home collection book karna hai" used to offer the ultrasound doctor's times, and "ECG ke liye appointment" asked which doctor. Now the patient gets the clinic's own words about it, and staff get a task to agree a time. An ultrasound does have a doctor, so its times are still offered.
- **Which test somebody needs is a doctor's decision.** "Kaunsa test karwana chahiye", "do I need this scan" and "ultrasound kyun karwana hai" got a price list. They now go to the clinical inbox. "Do I need an appointment for a test?" is still answered.
- **A question in between does not lose the choice.** After "fees kitni hai" or "address bhejo", "1" still books the time that was offered, and "fees?" gives the fee of that doctor only.
- **A price question can name several tests**, and "thyroid ka rate" needs no word "test". Every test it names is in the answer.
- **"Is there a lady doctor?" goes to staff**, because CareCrew does not record whether a doctor is a woman or a man.
