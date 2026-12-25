# CareCrew progress

To continue in a new session: read `PROJECT_BRIEF.md` and this file, then carry on from "Next steps".

## Now

- **Working on:** synthetic demo data, then the web app shell and simulator (phases 1 and 5).
- **Branch:** `main`, remote `origin` = https://github.com/Kartik-018/CareCrew.git
- **Last pushed commit:** run `git log origin/main -1`. The commit that updates this file cannot contain its own hash.
- **Commit rule:** commits carry Kartik's git identity only, with no co-author or tool attribution lines.

## Next steps

1. Seed script: two synthetic clinics with doctors, about 40 patients, templates and staff.
2. `apps/web`: design system, fonts, light and dark themes, English and Hindi, layout shell.
3. Simulator screen on top of `Pipeline`, with the demo scripts and guided demo.
4. Mock AI provider (`packages/llm`), then phase 6 agents.

## Checklist

### Phase 1: foundation
- [x] Git remote connected and first push verified
- [x] `PROJECT_BRIEF.md`, `ARCHITECTURE.md`, `PROGRESS.md`, `DECISIONS.md`
- [x] Monorepo, pinned toolchain, lint and type check
- [x] CI workflow
- [x] Environment validation and brand config
- [ ] Design system, layout shell, fonts, light and dark themes
- [ ] English and Hindi UI
- [x] Encrypted JSON store for demo mode (and in-memory store, same test suite)
- [x] Access control and masking
- [ ] Audit log written by every read, change and export of patient data
- [ ] Synthetic demo data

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
- [ ] Simulator with scripts and guided demo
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

- Commit `dd535bd` has a Claude co-author line. Removing it needs a force-push, which the brief forbids, so it stays unless Kartik approves that.
- Docker is installed, but its engine was not running on 2026-12-25. Local Postgres tests use PGlite unless Docker is started.
- Port 5432 on this computer belongs to another Postgres. CareCrew must use a different port.
- On Windows, start tests with `pnpm test`. Running `pnpm exec vitest` from a folder opened as `c:\` (lowercase drive letter) loads Vitest twice, and every file fails with "reading 'config'".

## Run, test and build

Run `corepack enable` once, then:

| Command | What it does |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm typecheck` | Type check every package |
| `pnpm lint` | Lint |
| `pnpm test` | Unit tests |
| `pnpm build` | Production build (no buildable app yet) |

Do not run `pnpm setup` or `pnpm doctor` without `run`: those are pnpm's own commands. See decision 8.
