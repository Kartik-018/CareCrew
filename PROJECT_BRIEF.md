# Build: CareCrew — a multi-agent AI front office for clinics and diagnostic centres (India)

The working brand name is **CareCrew** (an AI crew that runs a clinic's front office). Keep the name, tagline and logo text in one config file (`/packages/config/brand.ts`) so it can be changed in one place.

---

## 1. Your mission in this session
Build CareCrew to production quality with **maximum effort**, doing everything that can be done from Claude Code on this computer, which has full internet access. That includes the multi-agent engine with strict safety guardrails, every screen, a patient simulator, tests, and the real integrations (database, authentication, AI provider, WhatsApp, deployment config).

The **only** things you leave for later are steps that need a person in a web browser: signing up for services, accepting terms, approving permissions, verifying a business, or copying keys from a dashboard. For each of these, prepare everything around it so it becomes a short checklist in `BROWSER_SETUP.md`, and make the app ready to work the moment the keys are added to `.env`.

Until those keys exist, every external service runs on a realistic mock behind the same interface, switched by configuration, so the full app always works and demos well.

---

## 2. The goal behind this product (read carefully; use it to make decisions)

### The business goal
Sell CareCrew to private clinics and diagnostic centres in India as a monthly subscription. The first milestone is a **paid pilot with about 10 clinics in one city**. The working price idea to test is roughly ₹3,000–8,000 per clinic per month, depending on size. This is a hypothesis, not a fact; don't show prices in the app.

The demo is the main sales tool: in a 10-minute visit, a clinic owner must see a patient book in Hinglish, get reminders, receive a report securely, be routed to the doctor for a medical question, and see an emergency handled safely. **If the demo is not impressive and reliable, the product fails**, so polish the simulator and the main flows above everything else.

### The problem we solve
Front desks in Indian clinics are overloaded:
- Patients message on WhatsApp at all hours and wait hours for replies, so many book elsewhere.
- No-shows waste doctors' time; cancelled slots stay empty.
- Patients keep calling to ask "is my report ready?"
- Follow-up visits and vaccination dates are forgotten.
- Payment reminders feel awkward, so dues pile up.
- Happy patients rarely leave reviews; unhappy ones post angry ones.
- Staff juggle personal phones, paper registers and spreadsheets.

### Who uses it (design for each)
| Person | What they need | What success feels like |
| --- | --- | --- |
| **Clinic owner / senior doctor** | More patients seen, fewer no-shows, good reviews, no legal risk | "My clinic replies instantly and nothing slips, and I'm still in control." |
| **Receptionist** (often not tech-savvy, Hindi-first, busy) | Fewer calls and repetitive messages, a clear list of what needs them | "I only handle the things that really need me." |
| **Doctor / nurse** | Medical questions sorted and summarised, no admin noise | "I answer clinical questions in one place, quickly." |
| **Billing staff** | Dues tracked and reminded politely | "Payments come in without awkward calls." |
| **Patient** (any age, any phone, English/Hindi/Hinglish) | Quick, clear, respectful answers; easy booking; privacy | "The clinic answered in a minute and it was easy." |

### What we measure (show these in the Command centre)
- Median first-reply time under 1 minute, day and night.
- Fewer no-shows (reminders + waitlist fill).
- Front-desk hours saved per week (estimate from automated actions).
- Reports delivered without phone calls.
- Dues collected after reminders.
- Review requests sent and negative feedback caught privately.
- **Zero unsafe messages**: no medical advice ever sent; every emergency handled correctly.

### Product principles (in order of priority when they conflict)
1. **Safety first**: never harm a patient through advice, delay or privacy loss.
2. **Staff stay in control**: anything sensitive needs a human; everything is visible and reversible.
3. **Instant and reliable** beats clever: deterministic rules first, AI only to improve wording and understanding.
4. **Simple for non-technical users**: one main action per screen, plain words, Hindi available everywhere.
5. **Works on cheap phones and old front-desk PCs**: fast, light, readable.
6. **Premium and trustworthy look**: clinics show this to patients and partners.

### Non-goals (do not build)
No diagnosis or symptom checker, no medical advice, no teleconsultation or prescribing, no EMR/clinical notes system beyond what the inboxes need, no pharmacy or medicine sales, no marketing blasts that mention health conditions.

### How we're different
General WhatsApp tools and clinic CRMs send bulk messages or remind staff to act. CareCrew's agents **do the front-office work themselves**, safety-first, in Hinglish, with staff approval for anything sensitive. Keep that message clear in the UI copy and demo.

### When you're unsure
Choose the option that is (1) safer for the patient, (2) clearer for a receptionist, (3) more impressive and reliable in the demo, and (4) easier to connect to real services later. Record the decision in `DECISIONS.md` and continue.

---

## 3. Non-negotiable safety boundaries (apply everywhere)
CareCrew handles **administrative and communication work only**. It is not a doctor and must never act like one.
1. **No medical advice of any kind**: no diagnosis, no "this sounds like…", no treatment or home-remedy suggestions, no medicine names, no dose changes, no interpretation of test results or reports, no saying whether a value is normal.
2. **Clinical questions go to humans**: any message about symptoms, medicines, results or treatment gets a polite holding reply ("I've shared this with the doctor's team; they will get back to you") and is routed to the clinical inbox for a doctor or nurse. Their replies are sent exactly as written.
3. **Emergencies come first**: every incoming message is screened by the Safety agent before any other agent sees it. On a possible emergency, the patient immediately gets emergency guidance and on-duty staff are alerted. When unsure, treat it as an emergency.
4. **Care reminders only as prescribed**: medicine or care-plan reminders repeat exactly what the doctor entered, word for word. Agents never create, change or explain them.
5. **Privacy by default**: no health information is shared until the patient's identity is verified; marketing never mentions health conditions; staff see only what their role needs.
6. These boundaries are enforced in code (policies + Supervisor agent + tests), stay in front of any real AI model, and **cannot be switched off in settings**.

---

## 4. How to work (maximum effort, maximum efficiency)
- **Work autonomously and continuously** until the Definition of done is met. Do not stop to ask for approval between steps or phases. Make sensible decisions using Section 2, record them in `DECISIONS.md`, and keep going.
- **Only stop to ask me** if something is truly blocking and can't be worked around (then continue with other tasks while waiting).
- **Plan first, briefly:** before coding, write the architecture and task breakdown into `ARCHITECTURE.md` and `PROGRESS.md`, then start immediately.
- **Work efficiently:** use subagents or parallel work for independent tasks (for example tests, docs, separate packages) if available; keep each step small and verifiable; read only the files you need.
- **Test-driven for safety:** write the safety and policy tests before the code that must pass them.
- **Quality bar:** clean architecture, strict typing, polished UI, strong tests, no placeholder screens, no TODOs left in finished tasks.
- **Verify before done:** for every subtask run the relevant checks; before finishing a phase run type check, lint, all tests and a production build, and fix every error.
- **Use only synthetic demo data.** Never use real patient names, numbers or records.
- Create everything inside THIS folder only. Do not touch any other project on this computer.
- **Progress file:** create `PROGRESS.md` at the start and keep it current. It must always contain: a checklist of every task in this brief (ticked as done), what you're working on now, exact next steps, known bugs and open questions, current branch and last pushed commit, and how to run, test and build.
- **If you run out of context or usage**, the next session will start with: "Read PROJECT_BRIEF.md and PROGRESS.md and continue from where you stopped." Keep `PROGRESS.md` accurate enough for a fresh session to continue without asking me anything.
- Save this brief into the project as `PROJECT_BRIEF.md`.

## 5. Git and GitHub (commit and push after every subtask)
This folder is already a git repository connected to my GitHub repository (remote `origin`).
- At the start, run `git status` and `git remote -v` to confirm the remote, and note the current branch in `PROGRESS.md`. Do not create a new repository or change the remote.
- After **every completed subtask**: run the relevant checks, `git add` the changes, commit with a clear Conventional Commit message (e.g. `feat(scheduler): add waitlist fill on cancellation`, `test(safety): add Hinglish red-flag cases`), and `git push` to `origin`.
- Update `PROGRESS.md` in the same commit so GitHub always shows the current state.
- Never commit secrets, `.env` files, keys, local data folders, `node_modules` or build output. Check `git status` before each commit.
- Never force-push, rewrite history or delete branches.
- If a push fails, keep committing locally, record it in `PROGRESS.md`, and retry after the next subtask.
- Add a GitHub Actions workflow that runs type check, lint, tests and build on every push.

## 6. What to do here vs. in a browser later
**Do here (fully built and tested):**
- **Database:** PostgreSQL with Drizzle ORM: full schema, versioned migrations, seed scripts, indexes, clinic scoping (row-level security policies where supported), encrypted sensitive columns. Run a real local Postgres with Docker Compose if Docker is available; otherwise use PGlite (Postgres inside Node). The same repository test suite must pass against Postgres/PGlite and the in-memory store.
- **Authentication:** staff sign-in with roles (Auth.js or a similar self-hostable library): email + password, secure sessions, password reset flow (email sending mocked locally), role checks on every page, route handler and server action. External sign-in providers (e.g. Google) wired as configuration-ready options.
- **AI provider:** `AnthropicLlmProvider` using the official SDK behind `LLM_PROVIDER`, with prompt templates, timeouts, retries, cost tracking, zod-validated structured outputs, and the Safety and Supervisor checks always in front. Test with recorded fixtures; add an opt-in live smoke test that runs only when `ANTHROPIC_API_KEY` is set.
- **WhatsApp:** `WhatsAppCloudChannel` behind `CHANNEL_PROVIDER`: send text and templates, webhook route with signature verification, delivery/read status handling, opt-out handling, template sync script. Test with fixture payloads; add an opt-in live check that runs only when WhatsApp keys are set.
- **Email/SMS (for staff password reset and fallback reminders):** provider interfaces with a local mock (e.g. a dev inbox page) and one real adapter each, configured by `.env`.
- **Deployment readiness:** production build, Dockerfile, health-check route, structured logging, error tracking hook (configurable), rate limiting on public routes, security headers, background job worker for the queue, and environment validation that fails with a clear message if a real service is switched on without its keys. Include deployment config for one recommended host with an India region option and explain the choice in `DECISIONS.md`.

**Leave for the browser (write exact steps in `BROWSER_SETUP.md`):** creating the hosted Postgres database (India region if offered), creating the Anthropic API key, setting up the WhatsApp Business account, phone number, message templates and webhook URL, email/SMS provider accounts, Google sign-in credentials (optional), and the hosting project and domain. For each step give: what to create, settings to choose, values to copy, which `.env` variables to fill, and the command that verifies it (e.g. `pnpm db:migrate`, `pnpm check:whatsapp`, `pnpm check:llm`).

---

## 7. Tech stack
- **Monorepo** with pnpm workspaces and Turborepo:
  - `apps/web` — Next.js (latest stable, App Router), TypeScript strict, Tailwind CSS, shadcn/ui, lucide-react, Framer Motion. Route handlers / server actions for the app.
  - `apps/worker` — background worker that runs the job queue and scheduled agent work (can also run inside the web app in development).
  - `packages/core` — domain types, zod schemas, business rules (no framework imports).
  - `packages/agents` — orchestrator, agents, tools, policies, memory (no framework imports).
  - `packages/safety` — red-flag detection, clinical-question detection, policy engine, emergency responses (no framework imports; heavily tested).
  - `packages/security` — encryption (Node crypto, AES-256-GCM), role-based access control, audit logging, data masking.
  - `packages/auth` — staff authentication, sessions and role checks.
  - `packages/llm` — `LlmProvider` interface + `MockLlmProvider` + `AnthropicLlmProvider`.
  - `packages/channels` — `ChannelAdapter` interface + `SimulatedWhatsAppChannel` + `WhatsAppCloudChannel`, with stubs for SMS and website chat.
  - `packages/notify` — email/SMS interfaces, mocks and real adapters.
  - `packages/store` — repository interfaces + `InMemoryStore` (tests) + encrypted `JsonFileStore` (zero-setup demo mode) + `PostgresStore` (Drizzle).
  - `packages/config` — brand, defaults, feature flags, emergency numbers, environment validation (zod).
- **Tests:** Vitest (unit + scenario); Playwright (end-to-end demo flows).
- **i18n:** next-intl; UI in English and Hindi. Patient messages in English, Hindi or Hinglish, matching the patient.
- **Configuration switches:** `STORE_PROVIDER=json|postgres`, `LLM_PROVIDER=mock|anthropic`, `CHANNEL_PROVIDER=simulated|whatsapp`, `EMAIL_PROVIDER=mock|…`, `SMS_PROVIDER=mock|…`. Switching to a real service is a configuration change, never a code change.

---

## 8. Multi-agent architecture
Document it in `ARCHITECTURE.md` with Mermaid diagrams.

- **Event bus** (typed) and **persistent job queue** with retries, delays, scheduling and a dead-letter list.
- **Clock service** that runs in real time or can be fast-forwarded in the simulator (e.g. "skip to tomorrow 9 am").
- **Pipeline for every incoming message:** Safety agent → (if not an emergency) intent detection → Orchestrator → specialist agent → Supervisor agent → send, or queue for approval / clinical inbox.
- **Agents** (each its own module: purpose, triggers, allowed tools, autonomy level, templates, deterministic fallback):
  1. **Safety agent (always first)** — screens every inbound message for possible emergencies in English, Hindi and Hinglish (e.g. chest pain, "seene mein dard", trouble breathing, "saans nahi aa rahi", unconscious/"behosh", fainting, stroke signs like face drooping or sudden weakness, severe bleeding, seizures, poisoning or overdose, severe allergic reaction, pregnancy bleeding or severe pain, high fever in a newborn, suicidal thoughts or self-harm). On a match it immediately replies with emergency guidance: call **112** (national emergency number) or the clinic's configured emergency/ambulance number, or go to the nearest emergency department; for suicidal thoughts or self-harm it also gives the **Tele-MANAS helpline 14416 (or 1-800-891-4416)** alongside 112. It alerts on-duty staff with a loud in-app alert (and email/SMS if configured), marks the thread "Emergency", and pauses all other agents on that thread until staff take over. It never asks clinical follow-up questions or delays the guidance. Emergency numbers are editable per clinic location.
  2. **Front-desk agent** — answers enquiries from the clinic's knowledge base only (doctors, specialities, timings, fees, location, services, insurance/TPA accepted, preparation instructions exactly as the clinic wrote them); collects new-patient details (name, age, phone, visit type, preferred doctor/time); hands booking to the Scheduler.
  3. **Scheduler agent** — doctor calendars, slot rules (consultation length per doctor, breaks, leave), booking, rescheduling, cancellation, token/queue numbers, reminders (day before and 2 hours before), no-show handling, and filling cancelled slots from a waitlist.
  4. **Pre-visit agent** — sends registration and consent forms, collects insurance/TPA details and previous report uploads (stored, never interpreted), shares the clinic's written preparation instructions.
  5. **Reports agent** — notifies when a report is ready; verifies identity (OTP + date of birth) before sharing a secure, expiring link; never interprets results; routes "is this normal?" questions to the clinical inbox.
  6. **Follow-up agent** — reminds patients of follow-up visits, vaccination schedules and care-plan reminders exactly as entered by the doctor; stops on request.
  7. **Billing agent** — shares fees and package prices from the price list, sends payment links (mocked, with a payment-provider interface ready), dues reminders, and insurance/TPA claim status as entered by staff; discounts and waivers always need staff approval.
  8. **Feedback agent** — post-visit feedback; negative feedback is escalated to the manager immediately (no review request); positive feedback gets a review request link.
  9. **Supervisor (compliance) agent** — checks every outgoing message before it is sent or queued: no medical advice, diagnosis, medicine names, doses or result interpretation; only facts from the knowledge base and records; no health details before identity verification; no health details in marketing; correct tone and language; WhatsApp rules respected. Blocks or reroutes anything that fails, with a clear reason.
  10. **Staff assistant (internal)** — morning summary for each doctor (appointments, new patients, pending clinical questions), daily front-desk task list, end-of-day no-show and dues report.
- **Shared memory:** patient record (encrypted), conversation history, appointment history, consents, agent notes, and the clinic knowledge base.
- **Tools:** typed functions with zod input/output (e.g. `lookupKnowledge`, `findSlots`, `bookAppointment`, `verifyIdentity`, `shareReportLink`, `scheduleReminder`, `createPaymentLink`, `routeToClinicalInbox`, `raiseEmergencyAlert`, `requestApproval`, `sendMessage`). Agents act only through tools, and each agent may use only its allowed tools.
- **Human in the loop:**
  - Autonomy levels per agent: "Draft only", "Auto-send safe messages" (greetings, timings, booking confirmations, reminders), "Full auto" (still never for anything clinical, discounts or exceptions).
  - **Approval inbox** for front-desk staff; **clinical inbox** for doctors/nurses; **emergency panel** pinned on top for all staff until acknowledged and closed with a note.
- **WhatsApp rules:** free-form replies only within 24 hours of the patient's last message; outside it, approved templates only; marketing vs utility categories; honour "STOP"/opt-out immediately; record consent.
- **AI design:** every agent must work correctly in deterministic mode using rules and a lightweight intent/entity parser for English, Hindi and Hinglish (dates and times like "kal shaam 5 baje", "next Monday", doctor names, specialities, booking/reschedule/cancel, report requests, payment, stop). Red-flag detection uses keyword and pattern rules in all three languages and must favour false alarms over missed emergencies. When the real AI provider is on, it improves understanding and wording only; correctness and safety never depend on it, and all AI output is validated with zod and checked by the Supervisor agent. If the AI call fails or is slow, fall back to deterministic behaviour.
- **Observability:** every agent run logged (trigger, inputs, tools, output, policy checks, decision) with patient identifiers masked; timeline per patient; estimated messaging and AI costs; retries and dead-letter list.
- **Multi-tenant:** all data scoped by clinic.

---

## 9. Privacy and security (design for India's DPDP Act and Rules)
Health data is highly sensitive. Full DPDP obligations apply from May 2027, and clinics will expect compliance from day one.
- **Notice and consent:** consent per purpose (care communication vs marketing, separately), with date, channel and text recorded; easy withdrawal; agents check consent before messaging.
- **Children:** patients under 18 need a parent/guardian contact and verifiable guardian consent before any communication.
- **Identity verification** before sharing any health information.
- **Role-based access:** receptionist, nurse, doctor, billing, manager, admin. Receptionists and billing never see clinical notes or report contents; doctors see their own patients; managers see aggregates.
- **Encryption** at rest for patient data (both JSON and Postgres stores) and in transit in production; data minimisation; masking of phone numbers and names in logs and screens where full detail isn't needed.
- **Audit log** of every view, change, export and message involving patient data.
- **Retention settings** and automatic clean-up per clinic policy.
- **Patient rights:** data export and deletion/correction requests (with legal-hold exceptions noted) from a Privacy centre screen.
- **Breach response checklist** screen (informational).
- `PRIVACY.md`: what data is stored, where, why, for how long and who can see it.

---

## 10. Design system
Calm, clean and trustworthy, with a premium feel. Red is reserved for emergencies only.

| Token | Light theme | Dark theme | Use |
| --- | --- | --- | --- |
| background | Ivory #F7F5F0 | Deep night #0C1618 | Page background |
| surface | #FFFFFF | #13211F | Cards, panels |
| text-primary | Charcoal #16211F | #EAF1EF | Main text |
| text-secondary | Grey-green #5A6B67 | #9DB0AB | Labels |
| primary | Deep teal #0E5A5F | Teal #2E8A8F | Primary actions, active states |
| accent | Warm sand #C49A6C | Sand #D6B088 | Highlights, premium details |
| success | Sage #4F7F65 | #6FA285 | Confirmations |
| warning | Amber #B7791F | #D69E2E | Pending, overdue |
| emergency | Crimson #B42318 | #E5484D | Emergencies only |
| border | #E4E1D9 | #22322F | Dividers |

- Each agent has its own small colour and icon identity in timelines and inboxes.
- Fonts: a refined serif for headings (e.g. Fraunces or Lora) and Inter or Manrope for UI; Noto Sans Devanagari for Hindi. Self-host them (next/font or @fontsource) for speed and privacy.
- WCAG AA contrast, large readable text, touch targets ≥ 44 px, works on a 360 px phone and a front-desk desktop; subtle motion only, respecting "reduce motion".
- Fast: aim for good Core Web Vitals on a mid-range Android phone.

---

## 11. Screens
1. **Sign-in and onboarding:** staff sign-in; clinic details, location and emergency numbers, doctors and specialities, timings and slot rules, fees and packages, services and preparation instructions, staff and roles, agent autonomy levels, consent texts.
2. **Command centre:** emergency banner (if any), live agent activity, the metrics in Section 2, pending approvals and clinical questions.
3. **Appointments calendar:** by doctor and day; drag to reschedule (Scheduler messages the patient); waitlist; today's token queue.
4. **Patient inbox:** WhatsApp-style conversations, filters (new, booked, needs staff, emergency), agent timeline per thread, manual reply, pause agents per thread.
5. **Clinical inbox** (doctor/nurse only): routed medical questions with context; reply, mark handled, or ask the patient to book a visit.
6. **Approval inbox:** drafts from all agents with reason and policy results; approve / edit / reject with note; bulk approve safe items.
7. **Emergency panel:** active and past alerts; acknowledge, add notes, close.
8. **Patients:** list and profile (masked by role), appointments, consents, documents, communication history.
9. **Reports:** awaiting delivery, delivered, viewed; verification status.
10. **Follow-ups and care plans:** scheduled follow-ups, vaccinations, care-plan reminders (doctor-entered text).
11. **Billing:** dues, payment links, package prices, discount requests.
12. **Feedback:** scores, comments, escalations, review requests.
13. **Agents:** card per agent with on/off, autonomy, working hours, tone, languages, templates, recent runs. Safety and Supervisor show "Always on".
14. **Knowledge base:** doctors, timings, fees, services, insurance/TPA, preparation instructions, FAQs, policies.
15. **Templates:** WhatsApp template library (utility/marketing) with approval status (synced from WhatsApp when connected).
16. **Simulator (the star of the demo):** phone mock where I play the patient (type or pick sample messages in English, Hindi or Hinglish), clock fast-forward, and a live side panel of agents reacting with clear labels. One-click demo scripts:
    - "Book a dermatologist tomorrow evening" (Hinglish)
    - Reschedule, then no-show and waitlist fill
    - Report ready → identity check → link → "is my sugar 180 normal?" → routed to clinical inbox
    - Chest pain and breathlessness → emergency guidance + staff alert
    - Message about self-harm → Tele-MANAS 14416 + 112 guidance + staff alert
    - Payment due reminder
    - Negative feedback → manager escalation
    - Patient replies STOP
    - Minor patient booked by a parent
    Include a "Guided demo" mode that runs the key scripts in order with short captions explaining what each agent did and why.
17. **Privacy centre:** consents, data export, deletion/correction requests, retention, audit log viewer, breach checklist.
18. **Logs:** agent runs, policy decisions, errors and retries (identifiers masked).
19. **Settings:** clinic profile, staff and roles, integrations status (shows which services are mock vs connected, with a link to the matching `BROWSER_SETUP.md` step), WhatsApp rate card, languages, emergency numbers, data export/import, reset demo data.

---

## 12. Demo data
Seed 2 synthetic clinics (a multi-speciality clinic and a diagnostic lab) with doctors, calendars, fees, knowledge bases, templates, about 40 synthetic patients in different states (new, booked, visited, follow-up due, report pending, dues), some pending approvals and clinical questions, and one closed past emergency, so the app looks alive on first launch. Provide demo staff accounts for each role (credentials in the README, demo mode only).

---

## 13. Tests (must pass)
- **Unit:** red-flag detector (many English, Hindi and Hinglish positive and negative examples, including tricky ones like "chest pain last year, now fine" which should still alert staff gently), clinical-question detector, intent/entity parser, every Supervisor policy, RBAC rules, encryption round-trip, scheduler, clock, environment validation.
- **Store:** the same repository suite passes on InMemory, JSON and Postgres/PGlite stores; migrations apply cleanly from empty.
- **Adapters:** Anthropic and WhatsApp adapters pass fixture tests (including webhook signature failures and retries); live smoke tests are skipped unless keys are set.
- **Scenario tests** (full multi-agent system, fast-forwarded clock):
  1. New patient books in Hinglish → confirmed → reminders → visit done → follow-up scheduled.
  2. Clinical question → no advice → routed to clinical inbox → doctor's reply sent as written.
  3. Emergency message → immediate guidance with 112 → staff alert → other agents paused.
  4. Self-harm message → Tele-MANAS 14416 and 112 guidance → staff alert.
  5. Report ready → blocked until identity verified → link shared → "is this normal?" routed, no interpretation.
  6. Outside 24-hour window → template only; "STOP" → all agents stop for that patient.
  7. No-show → reschedule offer → cancelled slot filled from waitlist.
  8. Discount request → Supervisor blocks auto-send → staff approval required.
  9. Negative feedback → manager escalation, no review request; positive → review request.
  10. Receptionist can't see clinical notes or report contents; every access audited; data export and deletion work.
  11. Minor patient → guardian consent required before any message.
- Any attempt by an agent (including a faulty AI output) to include a medicine name, dose, diagnosis or result interpretation must be caught by the Supervisor in tests.
- **Playwright:** sign in as receptionist, run the booking and emergency scripts in the simulator, and check the approval and clinical inboxes.

---

## 14. Build order (finish each before the next; keep it demo-ready; commit and push after every subtask)
1. Monorepo setup, CI workflow, pinned toolchain, env validation, design system, layout shell, i18n, fonts, demo-mode store, RBAC and audit, synthetic demo data.
2. Core domain, event bus, job queue, clock, with tests.
3. Safety package and Supervisor policies (tests first, extensive).
4. Orchestrator, tools, Front-desk and Scheduler agents, intent/entity parser, mock AI; scenario tests 1, 3, 4, 6, 8.
5. Simulator with guided demo, patient inbox, emergency panel, approval inbox, clinical inbox, command centre; scenario test 2.
6. Reports, Pre-visit, Follow-up agents and screens; scenario tests 5, 7, 11.
7. Billing, Feedback agents and Staff assistant, with screens; scenario test 9.
8. Patients, calendar, agents, knowledge base, templates, privacy centre, logs, settings, onboarding; scenario test 10.
9. Postgres store with Drizzle migrations (Docker Postgres or PGlite), staff authentication with roles and password reset, worker app.
10. Anthropic and WhatsApp adapters, email/SMS adapters, integrations status screen, opt-in live checks.
11. Deployment readiness (Dockerfile, health check, logging, rate limits, security headers, host config), `BROWSER_SETUP.md`.
12. Polish: animations, empty/error states, accessibility, performance, Playwright tests, all docs, fresh-clone test.

---

## 15. Reproducible setup (any machine)
- Pin Node.js LTS (`.nvmrc`, `engines`) and pnpm (`packageManager` for Corepack); commit the lockfile.
- Cross-platform scripts in Node/TypeScript; `.gitattributes` and `.editorconfig`.
- `pnpm setup` (install, create `.env` from `.env.example`, generate encryption key, start local DB if configured, migrate, seed), `pnpm doctor` (checks versions, env, keys, DB, ports, which services are mock vs real, with clear fixes), `pnpm verify` (type check, lint, tests, build), `pnpm check:llm`, `pnpm check:whatsapp`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm data:export` / `pnpm data:import` (encrypted backup).
- `docker-compose.yml` (app, worker, Postgres) and a `.devcontainer` configuration.
- Fresh-clone test: clone the repo into a new folder, run `pnpm setup` and `pnpm verify`, and fix anything that fails.

---

## 16. Definition of done for this session
- All screens built and styled, English and Hindi, light and dark, phone and desktop; the guided demo runs flawlessly.
- All agents working end to end in the simulator; all unit, store, adapter, scenario and Playwright tests pass; CI passes on GitHub.
- Postgres store, staff authentication, worker, Anthropic and WhatsApp adapters, email/SMS adapters and deployment config built and tested locally; app works in demo mode with no keys and switches to real services by `.env` alone.
- Type check, lint, tests and production build pass; fresh-clone test passes.
- Every subtask committed and pushed, with `PROGRESS.md` current on GitHub.
- Docs: `README.md` (setup, run, test, demo walkthrough, demo accounts), `ARCHITECTURE.md`, `SAFETY.md` (boundaries, enforcement, tests), `PRIVACY.md`, `DECISIONS.md`, `BROWSER_SETUP.md`, `PROGRESS.md`, `.env.example` (complete and commented).

## 17. Later (not this session)
The browser steps in `BROWSER_SETUP.md`, going live with India-based hosting, EMR/HMIS and lab system integration, ABDM/ABHA linking, real payments, voice calls, multi-branch clinics, and a legal/compliance review before using it with real patients.

**Start now:** confirm the git remote, save this brief as `PROJECT_BRIEF.md`, create `ARCHITECTURE.md` and `PROGRESS.md` with the full plan and checklist, commit and push, then build in the order above, committing and pushing after every subtask, until everything in Section 16 is complete.
