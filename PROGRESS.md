# CareCrew progress

To continue in a new session: read `PROJECT_BRIEF.md` and this file, then carry on from "Next steps".

## Now

- **Working on:** nothing. All 12 phases are built and Section 16 of the brief is checked, except for the real accounts, which need the steps in `BROWSER_SETUP.md`.
- **Branch:** `main`, remote `origin` = https://github.com/Kartik-018/CareCrew.git
- **Last pushed commit:** run `git log origin/main -1`. The commit that updates this file cannot contain its own hash.
- **Commit rule:** commits carry Kartik's git identity only, with no co-author or tool attribution lines.

## Next steps

1. Kartik: the browser steps in `BROWSER_SETUP.md`, then the live checks (`pnpm check:llm` and the others).
2. Kartik: decide the open question about review requests, below.
3. Later work from Section 17 of the brief.

Form actions for the staff screens are in `apps/web/src/server/desk-actions.ts` (daily work) and `setup-actions.ts` (agents, settings, privacy).

Staff screens read and change patient data only through `packages/office`, which checks the role and writes the audit log.

## Checklist

### Phase 1: foundation
- [x] Git remote connected and first push verified
- [x] `PROJECT_BRIEF.md`, `ARCHITECTURE.md`, `PROGRESS.md`, `DECISIONS.md`
- [x] Monorepo, pinned toolchain, lint and type check
- [x] CI workflow
- [x] Environment validation and brand config
- [x] Design system, fonts, light and dark themes, basic header (navigation comes with the other screens)
- [x] English and Hindi UI, with a test that both have the same lines
- [x] Encrypted JSON store for demo mode (and in-memory store, same test suite)
- [x] Access control and masking
- [x] Audit log for staff reading and changing patient data
- [x] Audit log for exports
- [x] Synthetic demo data

### Phase 2: core
- [x] Domain types and zod schemas
- [x] Event bus
- [x] Job queue with retries, scheduling and dead-letter list
- [x] Clock with fast-forward

### Phase 3: safety (tests first)
- [x] Red-flag detector in English, Hindi and Hinglish
- [x] Clinical-question detector and triage
- [x] Emergency replies, including Tele-MANAS
- [x] Supervisor policies
- [x] Pipeline uses `triageMessage` for every message (decision 10)
- [x] AI second opinion that can only raise an alert (decisions 10 and 22)

### Phase 4: first agents
- [x] Message pipeline and tool runner
- [x] Intent and entity parser, slot finder
- [x] Safety, Front-desk, Scheduler and Supervisor agents
- [x] Mock AI provider
- [x] Scenario tests 1 (without the follow-up part), 3, 4, 6, 8

### Phase 5: demo screens
- [x] Simulator with 6 scripts and guided demo
- [x] Remaining scripts: no-show and waitlist, reports, payment, feedback, minor
- [x] Patient inbox
- [x] Emergency panel
- [x] Approval inbox
- [x] Clinical inbox
- [x] Command centre: what needs staff, and the numbers
- [x] Command centre: live agent activity and every measure in section 2 of the brief
- [x] Scenario test 2 (done with phase 4)

### Phase 6: visits and reports
- [x] Pre-visit, Reports and Follow-up agents
- [x] Scenario tests 5, 7, 11
- [x] Report link and registration form for patients
- [x] Staff screens: reports, follow-ups

### Phase 7: billing and feedback
- [x] Billing and Feedback agents
- [x] Scenario test 9
- [x] Payment link for patients
- [x] Staff screens: billing, feedback
- [x] Staff assistant: morning summary, task list and end-of-day numbers on the command centre

### Phase 8: remaining screens
- [x] Agent hours, languages, tone and autonomy change what agents do, and templates follow WhatsApp's rules (decisions 24 and 25)
- [x] Patients, calendar
- [x] Agents, knowledge base, templates
- [x] Privacy centre, logs, settings, onboarding
- [x] Backup, restore and demo reset (decision 28)
- [x] Scenario test 10, and rules for setup, privacy requests, retention and logs (decisions 26 and 27)

### Phase 9: database and sign-in
- [x] Postgres schema, migrations, row-level security, encrypted columns (decision 30)
- [x] The app switches to Postgres with `.env` (all browser tests also passed on a real server), and commands to migrate and seed
- [x] Same repository suite on all three stores, on PGlite and on a real server in CI
- [x] Staff sign-in, roles, password reset, invitations, optional Google sign-in (decision 31)
- [x] Command to create a real clinic, and a browser test of the app with demo mode off (decision 32)
- [x] Worker app, and `packages/runtime` shared with the web app

### Phase 10: real adapters
- [x] Anthropic provider with fixture tests, and `pnpm check:llm` (not run live yet: no API key)
- [x] WhatsApp Cloud channel, webhook reader and delivery tracking, with fixture tests
- [x] WhatsApp webhook route, template sync and set-up in the running app (decision 34), with a browser test that plays WhatsApp
- [x] Email (SMTP) and SMS (MSG91) adapters, and an interface for a payment service
- [x] Integrations status screen
- [x] Opt-in live checks for each service (none run live yet: no keys)

### Phase 11: deployment
- [x] Dockerfile, compose file, devcontainer, health check (CI starts all of it in Docker)
- [x] Logging, error hook, rate limits, security headers
- [x] Host config with an India region (decision 35, not tried on a real account yet)
- [x] `BROWSER_SETUP.md`

### Phase 12: polish
- [x] Set-up helpers: `setup`, `doctor`, `verify`, `data:export` and `data:import` (decision 36)
- [x] Empty and error states, motion, accessibility, performance (figures in decision 39)
- [x] Playwright tests for the first screens, run in CI
- [x] Playwright tests for the phase 8 screens
- [x] Playwright opens every page with the right role: phone, Hindi and dark, then desktop, English and light. It checks sideways scrolling, headings, WCAG 2 AA and errors (`E2E_PICTURES=folder` saves pictures)
- [x] The same checks for every page without a sign-in (sign-in, password, report, form, payment, ended link). Private links open in the language of the patient (decision 38)
- [x] About 100 everyday questions get a correct answer from the rules alone (decision 37), and the demo has a busy past week
- [x] Tasks for the front desk show in the inbox with their reason, and "Done" clears them without a message. Notes for staff are in Hindi too
- [x] `README.md`, `SAFETY.md`, `PRIVACY.md`, `ARCHITECTURE.md`, `.env.example`
- [x] Pages stay fast with a year of data (decision 40)
- [x] About 800 new messages and whole conversations sent through the rules: many more emergencies recognised, a visit is cancelled only on a clear request, choices and emoji understood (decision 41)
- [x] The diagnostic centre tried with everyday questions: tests, packages and home collection are booked through staff, which test somebody needs goes to a doctor, and a question in between no longer loses a choice (decision 42)
- [x] Fresh-clone test on 2026-12-26: a new clone was set up, passed `pnpm run verify` and played the guided demo to the end

## Known issues and open questions

- **For Kartik to decide: review requests.** The brief asks for a Google review only from happy patients. [Google's rules](https://support.google.com/contributionpolicy/answer/7400114?hl=en) do not allow a business to "selectively solicit positive reviews from customers", and a clinic could lose its reviews. Asking every patient would follow the rules.
- Staff can see that a patient sent a voice message or a photo, but cannot open it in CareCrew yet. They ask the patient, or call.
- WhatsApp, SMS, email and the AI service have only been tested against recorded answers. Run the live checks once keys exist.
- Google sign-in has not been tried with a real Google account, because no keys exist yet.
- Commit `dd535bd` has a Claude co-author line. Removing it needs a force-push, which the brief forbids, so it stays unless Kartik approves that.
- The Connections screen links to headings in `BROWSER_SETUP.md`: `whatsapp`, `ai`, `database`, `sms`, `email` and `payments`. Keep those names.
- To run the store tests on a real server, set `TEST_DATABASE_URL` to an empty database made for tests. For the browser tests, run `db:migrate` on it and set `E2E_DATABASE_URL`. The Postgres 17 programs in `C:\Program Files\PostgreSQL\17\bin` can start a temporary one on another port.
- Docker is installed, but its engine was not running on 2026-12-25. Local Postgres tests use PGlite unless Docker is started.
- Port 5432 on this computer belongs to another Postgres. CareCrew must use a different port.
- On Windows, start tests with `pnpm test`. Running `pnpm exec vitest` from a folder opened as `c:\` (lowercase drive letter) loads Vitest twice, and every file fails with "reading 'config'".

## Run, test and build

Run `corepack enable` once, then:

| Command | What it does |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm run setup` | Install packages, create `.env` with fresh secrets and, for PostgreSQL, the tables |
| `pnpm run doctor` | Say what is ready, what is real and what needs fixing. Changes nothing |
| `pnpm verify` | Types, lint, tests and build. `--browser` adds the browser tests |
| `pnpm data:export`, `pnpm data:import --from file` | Back up every clinic to `data/backups`, or put one back |
| `pnpm dev` | Run the app at http://localhost:3000 |
| `pnpm typecheck` | Type check every package |
| `pnpm lint` | Lint |
| `pnpm test` | Unit tests |
| `pnpm build` | Production build |
| `pnpm db:migrate` | Create or update the PostgreSQL tables |
| `pnpm db:seed` | Fill an empty database with the demo clinics |
| `pnpm clinic:create` | Create a real clinic and its first administrator (`DEMO_MODE=false`) |
| `pnpm demo:remove` | Take the demo clinics out before a real clinic starts (`DEMO_MODE=false`) |
| `pnpm worker` | Run planned work apart from the web app (`JOB_RUNNER=worker`) |
| `docker compose up --build` | Run the app, the worker and PostgreSQL in Docker |
| `pnpm run secrets` | Print new secrets for a server |
| `pnpm whatsapp:connect --pin 123456` | Register the clinic's own WhatsApp number, once |
| `pnpm templates:sync` | Send message templates to WhatsApp and read its decisions |
| `pnpm check:llm`, `check:whatsapp`, `check:email`, `check:sms` | Check a real service with the keys in `.env`. Add `--to` for a test message |
| `pnpm db:generate` | Write the next SQL migration after a change to `packages/store/src/postgres/schema.ts` |
| `pnpm test:e2e` | Browser tests against the production build (run `pnpm build` first) |

To sign in to the demo, choose a role on the first page. The accounts are also `receptionist@demo-clinic.example` (or `nurse`, `doctor`, `billing`, `manager`, `admin`) with the password `neem-tree-demo`.

To reset the demo, open Settings, then Data, and choose "Start again". Data from an older version is set aside by itself (decision 34).

Do not run `pnpm setup` or `pnpm doctor` without `run`: those are pnpm's own commands. See decision 8.
