# CareCrew architecture

CareCrew is a TypeScript monorepo. A small set of framework-free packages holds the rules, the agents and the safety checks. The web app and the worker are thin shells around them.

`DECISIONS.md` explains the reasons behind this design.

## System overview

```mermaid
flowchart LR
  Patient([Patient on WhatsApp]) <--> Channel[packages/channels]
  Staff([Clinic staff]) <--> Web[apps/web]
  Web --> Office[packages/office: what staff may do]
  Office --> Store
  Web --> Runtime[packages/runtime: agents and planned work]
  Channel --> Runtime
  Worker[apps/worker] --> Runtime
  Runtime --> Safety[packages/safety]
  Runtime --> LLM[packages/llm]
  Runtime --> Store[packages/store]
  Runtime --> Notify[packages/notify]
  Store --> Security[packages/security]
  Runtime --> Auth[packages/auth: staff sign-in]
  Auth --> Store
  Auth --> Notify
```

## Packages

| Path | Responsibility | May import |
| --- | --- | --- |
| `packages/config` | Brand, defaults, feature flags, emergency numbers, environment validation | nothing internal |
| `packages/core` | Domain types, zod schemas, business rules, clock, event bus | config |
| `packages/safety` | Red-flag and clinical-question detection, policy engine, emergency replies | core, config |
| `packages/security` | AES-256-GCM encryption, access control, audit logging, masking | core, config |
| `packages/llm` | `LlmProvider` interface, mock and Anthropic providers | core, config |
| `packages/channels` | `ChannelAdapter` interface, simulated and WhatsApp Cloud channels | core, config |
| `packages/notify` | Email and SMS interfaces, mocks and real adapters | core, config |
| `packages/store` | Repository interfaces; in-memory, encrypted JSON and Postgres stores | core, security, config |
| `packages/auth` | Staff sign-in, sessions, password links. What a role may do is in `packages/security` | core, security, store, notify, config |
| `packages/agents` | Orchestrator, agents, tools, job queue, shared memory | every package above except auth |
| `packages/office` | Everything staff and private links can do, with the role check and the activity record; backups; new clinics | core, security, safety, agents, store |
| `packages/demo` | Two invented clinics with about 40 patients | core, agents, store, llm, channels, notify |
| `apps/web` | Next.js screens, route handlers, server actions, simulator | all packages |
| `packages/runtime` | Builds the running system from `.env`: store, services, sign-in, pipeline, demo data and the job loop | every package above |
| `apps/worker` | Runs due jobs apart from the web app, and holds the commands (`pnpm db:migrate`, `clinic:create`, `data:export` and others) | runtime, office, store, channels, notify, security, config |

`core`, `safety` and `agents` never import a web framework, so they can be tested without a browser or a server.

## Incoming message pipeline

```mermaid
flowchart TD
  In[Incoming message] --> S{Safety agent}
  S -- possible emergency --> E[Send emergency guidance, alert staff, pause other agents]
  S -- no red flag --> C{Clinical question?}
  C -- yes --> CI[Holding reply and clinical inbox]
  C -- no --> I[Intent and entities]
  I --> O[Orchestrator]
  O --> A[Specialist agent using its allowed tools]
  A --> V{Supervisor agent}
  V -- pass, autonomy allows --> Send[Send]
  V -- pass, needs a person --> Q[Approval inbox]
  V -- fail --> B[Block or reroute, with the reason]
```

Rules that hold in every mode:

1. The Safety agent runs before anything else, on the raw text, using rules only. No setting or AI output can skip it.
2. All outgoing agent text passes the Supervisor. The only exceptions are the fixed emergency guidance and replies typed by staff, which are sent as written.
3. The AI provider reads each message once. It can raise an alert, name a request and add a friendly line above the fixed reply. Its answer is validated with zod, and the line is checked by the same Supervisor. A failure or timeout falls back to the rules (decision 22).
4. If the detector is unsure, the message is treated as an emergency.

## Agents and tools

An agent is a module with a purpose, triggers, an allow-list of tools, an autonomy level, templates and a deterministic path. The tool runner rejects any call that is not on that agent's allow-list and validates input and output with zod.

```mermaid
sequenceDiagram
  participant P as Patient
  participant S as Safety
  participant O as Orchestrator
  participant Sch as Scheduler
  participant V as Supervisor
  P->>S: "Kal shaam skin doctor ka appointment chahiye"
  S->>O: no red flag
  O->>Sch: book, dermatology, tomorrow evening
  Sch->>Sch: findSlots, bookAppointment
  Sch->>V: draft confirmation
  V->>P: checked confirmation is sent
```

## Staff sign-in

1. `apps/web/src/proxy.ts` sends visitors without a cookie to the sign-in page. This is a convenience, not the protection.
2. Every page, download and change calls `currentStaff` in `apps/web/src/server/staff.ts`. It checks the session and reads the person from the clinic's staff list.
3. The desks in `packages/office` receive that person, check the role for each action and write the audit log.

## Jobs and time

- The job queue is stored with the rest of the data. Jobs have a due time, attempts, a backoff delay and a dead-letter state.
- Every component reads time from the clock service. The simulator moves that clock forward and runs the jobs that fall due, in order, so reminders behave as they would in real time.
- The web app checks for due jobs itself. With `JOB_RUNNER=worker`, `apps/worker` does it instead. Several workers can run at once, because each job is claimed by one of them.

## Data

- Every record carries a `clinicId`, and repositories are created for one clinic, so an unscoped query is not possible through the interface.
- One repository test suite runs against the in-memory, JSON and Postgres stores.
- The JSON store encrypts its whole file. PostgreSQL has a column for each field, and those with names, contact details, message text or anything about health have the type `sealed`, which refuses plain text. A keyed fingerprint beside a phone number, email or WhatsApp message id makes it searchable.
- PostgreSQL also has row-level security. Clinic data is read and changed as the role `carecrew_app`, which sees one clinic per transaction, so a query that forgets the clinic finds nothing from another one.
- Work that must not overlap, such as answering one conversation, uses `Store.exclusive`. On PostgreSQL this also holds between the web app and the worker.

## Configuration switches

| Variable | Default | Real option |
| --- | --- | --- |
| `STORE_PROVIDER` | `json` | `postgres` |
| `LLM_PROVIDER` | `mock` | `anthropic` |
| `CHANNEL_PROVIDER` | `simulated` | `whatsapp` |
| `EMAIL_PROVIDER` | `mock` | `smtp` |
| `SMS_PROVIDER` | `mock` | `msg91` |
| `JOB_RUNNER` | `web` | `worker` |

The settings are checked when a program starts. It stops with a clear list when a real service is selected without its keys.

## On the internet

```mermaid
flowchart LR
  Browser([Browser]) --> Proxy["src/proxy.ts: limits, security headers, sign-in redirect"]
  Meta([WhatsApp]) --> Hook["/api/whatsapp: signature check, save, then answer"]
  Proxy --> App[apps/web]
  Hook --> App
  Host([Host]) --> Health["/api/health"]
  Health --> App
  App --> DB[(PostgreSQL)]
  Worker[apps/worker] --> DB
```

- One Docker image holds the web app, the worker and the commands. `docker-compose.yml` starts all of it on one computer, and `.do/app.yaml` on DigitalOcean. The tables are updated by a separate step before a new version starts.
- `/api/health` fails when the data cannot be reached, and says "late" when nothing runs the planned work.
- Errors are logged as one line of JSON with the kind of error and the place in the code, never the text of a message. With `ERROR_WEBHOOK_URL` a short note goes to a chat.
- GitHub checks types, lint, tests, the build, the store on a real PostgreSQL server, the browser tests and the Docker image on every push.
