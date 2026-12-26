# CareCrew

A crew of AI agents that runs the front office of a clinic or diagnostic centre in India. Patients write on WhatsApp in English, Hindi or Hinglish. CareCrew books visits, sends reminders, shares reports safely, follows up and collects dues. Staff approve anything sensitive.

CareCrew does office work only. It never gives medical advice: medical questions go to the doctor's team, and an emergency gets help before anything else. These limits are in the code and cannot be switched off. See [SAFETY.md](SAFETY.md).

**Everything runs without any account or key.** WhatsApp, SMS, email and AI are played by built-in stand-ins until you connect the real ones. All people in the demo are invented.

[![Deploy to DigitalOcean](https://www.deploytodo.com/do-btn-blue.svg)](https://cloud.digitalocean.com/apps/new?repo=https://github.com/Kartik-018/CareCrew/tree/main) puts the demo online. [BROWSER_SETUP.md](BROWSER_SETUP.md#demo-online) says what to type there.

| The simulator: a patient books in Hinglish | The Command centre |
| --- | --- |
| ![A phone with a chat on the left, and what each agent did on the right](docs/pictures/simulator.png) | ![Visits today, what needs a person, and the figures of the last 7 days](docs/pictures/command-centre.png) |

<details>
<summary>The inbox on a phone, in Hindi</summary>
<img src="docs/pictures/inbox-phone.png" width="300" alt="A list of chats in Hindi. Those that need a person are marked">
</details>

## Start on your computer

You need [Node.js 22](https://nodejs.org) (22.13 or later) and Git.

```sh
git clone https://github.com/Kartik-018/CareCrew.git
cd CareCrew
corepack enable        # once for each computer, gives you the right pnpm
pnpm run setup         # packages, .env and new secrets
pnpm dev
```

On Windows, `corepack enable` can stop with "EPERM", because it writes to the folder of Node.js. Run that one line in a terminal opened with **Run as administrator**, and the rest in a normal one.

Then open <http://localhost:3000>. If something does not work, `pnpm run doctor` says what is wrong and how to fix it.

Use `pnpm run setup` and `pnpm run doctor` with the word `run`. Without it, pnpm starts its own commands with the same names.

With Docker instead: `node scripts/setup.mjs --env-only`, then `docker compose up --build`. This starts the app, the worker and PostgreSQL.

## Show the demo in 10 minutes

Before you start, sign in as **Admin**, open **Settings**, then **Data**, and choose **Start again**. That gives you fresh data.

Then sign in as **Receptionist** and open the **Simulator**. The phone on the left is the patient's. The right side shows what each agent did, and why. **Start guided demo** plays every situation by itself. To go at your own speed, choose them one at a time:

| Situation | What to point out |
| --- | --- |
| Book in Hinglish | A real open time, booked in two messages. **Skip to tomorrow 9 am** makes the reminder arrive. |
| Get a report | An SMS code and the date of birth come first, then a private link that expires. "Is this normal?" goes to the doctor. |
| Medical question | No advice. The question waits in the **Clinical inbox**. Sign in as **Nurse** to answer it. |
| Chest pain | The patient gets 112 and the clinic's number at once. An alert appears for staff, and the other agents pause. |
| Discount request | Nothing is promised. The reply waits under **Approvals**. |
| No-show and waitlist | A cancelled time goes to the next person waiting. |
| Payment due, Unhappy patient, Parent books for a child, Self-harm, STOP | One rule each: polite, private, and safe. |

Finish as **Manager** on the **Command centre**: reply time, no-shows, hours saved, dues collected, and what the Supervisor stopped before it reached a patient.

The app is in English and Hindi, light and dark, on a phone and on a desktop. The buttons are at the top of the page.

### Demo accounts

Choose a role on the first page, or sign in with one of these. The password is `neem-tree-demo`. They exist only while `DEMO_MODE=true`.

| Email | Sees |
| --- | --- |
| `receptionist@demo-clinic.example` | Inbox, calendar, patients, approvals. No medical notes or report contents |
| `nurse@demo-clinic.example` | Clinical inbox, reports, follow-ups |
| `doctor@demo-clinic.example` | The same, for their own patients only |
| `billing@demo-clinic.example` | Bills and dues |
| `manager@demo-clinic.example` | Numbers, approvals, feedback, agents, templates |
| `admin@demo-clinic.example` | Staff, settings, privacy, logs, backup |

There is also a diagnostic centre: `receptionist@demo-lab.example` and `manager@demo-lab.example`.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the app |
| `pnpm run doctor` | Says what is ready, what is real and what needs fixing |
| `pnpm verify` | Types, lint, tests and build. Add `--browser` for the browser tests |
| `pnpm test`, `pnpm test:e2e` | Only the tests, or only the browser tests (these need `pnpm build` first, and once `pnpm exec playwright install chromium-headless-shell`) |
| `pnpm data:export`, `pnpm data:import --from file` | Makes an encrypted backup of each clinic, or puts one back |
| `pnpm db:migrate`, `pnpm db:seed` | PostgreSQL: makes or updates the tables, adds the demo |
| `pnpm clinic:create`, `pnpm demo:remove` | For a real clinic (`DEMO_MODE=false`) |
| `pnpm check:whatsapp`, `check:llm`, `check:email`, `check:sms` | Tests a real service with the keys in `.env` |

[PROGRESS.md](PROGRESS.md) has the full list.

## Connect the real services

Each service is switched in `.env`, and the code stays the same. `.env.example` explains every setting, and [BROWSER_SETUP.md](BROWSER_SETUP.md) says where each key comes from. It also has the checklist before the first real patient.

| Setting | Stand-in | Real |
| --- | --- | --- |
| `STORE_PROVIDER` | `json`, an encrypted file | `postgres` |
| `CHANNEL_PROVIDER` | `simulated` | `whatsapp` |
| `LLM_PROVIDER` | `mock`, rules only | `anthropic` |
| `EMAIL_PROVIDER` | `mock`, a demo inbox | `smtp` |
| `SMS_PROVIDER` | `mock`, shown on the simulator phone | `msg91` |

The real services have been tested against recorded answers, not yet with real accounts. **Before real patients use CareCrew**, a doctor should review the emergency rules and a lawyer the privacy texts.

## Read more

| File | About |
| --- | --- |
| [SAFETY.md](SAFETY.md) | What CareCrew never does, how that is enforced, and what is still uncertain |
| [PRIVACY.md](PRIVACY.md) | What is stored, where, why, for how long, and who sees it |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the parts fit together |
| [DECISIONS.md](DECISIONS.md) | Why things are the way they are |
| [PROGRESS.md](PROGRESS.md) | What is done, what is open |
