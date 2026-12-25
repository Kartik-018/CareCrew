# CareCrew progress

To continue in a new session: read `PROJECT_BRIEF.md` and this file, then carry on from "Next steps".

## Now

- **Working on:** phase 5 staff screens: patient inbox, clinical inbox, approval inbox, emergency panel, command centre.
- **Branch:** `main`, remote `origin` = https://github.com/Kartik-018/CareCrew.git
- **Last pushed commit:** run `git log origin/main -1`. The commit that updates this file cannot contain its own hash.
- **Commit rule:** commits carry Kartik's git identity only, with no co-author or tool attribution lines.

## Next steps

1. App navigation and a demo role switch, then the staff screens listed above. Use `can` and `canSeePatient` from `packages/security` on the server for each one.
2. Write the audit log on every read and change of patient data.
3. Mock AI provider (`packages/llm`), then the phase 6 agents.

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
- [ ] Audit log written by every read, change and export of patient data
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
- [ ] AI second opinion that can only raise an alert (decision 10)

### Phase 4: first agents
- [x] Message pipeline and tool runner
- [x] Intent and entity parser, slot finder
- [x] Safety, Front-desk, Scheduler and Supervisor agents
- [ ] Mock AI provider
- [x] Scenario tests 1 (without the follow-up part), 3, 4, 6, 8

### Phase 5: demo screens
- [x] Simulator with 6 scripts and guided demo
- [ ] Remaining scripts: no-show and waitlist, reports, payment, feedback, minor (each needs its agent first)
- [ ] Patient inbox
- [ ] Emergency panel
- [ ] Approval inbox
- [ ] Clinical inbox
- [ ] Command centre
- [x] Scenario test 2 (done with phase 4)

### Phase 6: visits and reports
- [ ] Pre-visit, Reports and Follow-up agents and screens
- [ ] Scenario tests 5, 7, 11

### Phase 7: billing and feedback
- [ ] Billing and Feedback agents, Staff assistant, with screens
- [ ] Scenario test 9

### Phase 8: remaining screens
- [ ] Patients, calendar, agents, knowledge base, templates
- [ ] Privacy centre, logs, settings, onboarding
- [ ] Scenario test 10

### Phase 9: database and sign-in
- [ ] Postgres schema, migrations, seed, row-level security
- [ ] Same repository suite on all three stores
- [ ] Staff sign-in, roles, password reset
- [ ] Worker app

### Phase 10: real adapters
- [ ] Anthropic provider with fixture tests
- [ ] WhatsApp Cloud channel with fixture tests
- [ ] Email and SMS adapters
- [ ] Integrations status screen and opt-in live checks

### Phase 11: deployment
- [ ] Dockerfile, compose file, devcontainer, health check
- [ ] Logging, error hook, rate limits, security headers
- [ ] Host config with an India region
- [ ] `BROWSER_SETUP.md`

### Phase 12: polish
- [ ] Empty and error states, motion, accessibility, performance
- [ ] Playwright tests
- [ ] `README.md`, `SAFETY.md`, `PRIVACY.md`, `.env.example`
- [ ] Fresh-clone test

## Known issues and open questions

- **There is no sign-in yet (phase 9). Run the app on your own computer only, and do not deploy it.**
- Commit `dd535bd` has a Claude co-author line. Removing it needs a force-push, which the brief forbids, so it stays unless Kartik approves that.
- Docker is installed, but its engine was not running on 2026-12-25. Local Postgres tests use PGlite unless Docker is started.
- Port 5432 on this computer belongs to another Postgres. CareCrew must use a different port.
- On Windows, start tests with `pnpm test`. Running `pnpm exec vitest` from a folder opened as `c:\` (lowercase drive letter) loads Vitest twice, and every file fails with "reading 'config'".

## Run, test and build

Run `corepack enable` once, then:

| Command | What it does |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm run setup` | Create `.env` with fresh secrets |
| `pnpm dev` | Run the app at http://localhost:3000 |
| `pnpm typecheck` | Type check every package |
| `pnpm lint` | Lint |
| `pnpm test` | Unit tests |
| `pnpm build` | Production build |

To reset the demo, stop the app and delete `data/store.enc`.

Do not run `pnpm setup` or `pnpm doctor` without `run`: those are pnpm's own commands. See decision 8.
