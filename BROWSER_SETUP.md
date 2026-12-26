# Steps in the browser

CareCrew works without any of this: every outside service has a pretend version. This page lists what only a person can do, such as opening accounts and copying keys. Each part works on its own, so do them in any order after the first.

**Where the values go.** On your computer, in `.env`. On the server, in the DigitalOcean control panel: open the app, then **Settings**, **App-Level Environment Variables**, **Edit**. Tick **Encrypt** for every key, password and token. Never put real values in a file that goes to GitHub.

**How to check.** Run the check command on your computer with the values in `.env`. On the server, open the app's **Console** tab and use `node apps/worker/dist/cli.mjs` followed by the command name, for example `node apps/worker/dist/cli.mjs check-whatsapp`.

| Part | Needed for | Check with |
| --- | --- | --- |
| [Demo online](#demo-online) | Showing the demo on any phone | Open the address |
| [Hosting](#hosting) and [Database](#database) | A real clinic | `https://your-address/api/health` |
| [Email](#email) | Password links for staff | `pnpm check:email` |
| [WhatsApp](#whatsapp) | Real patient messages | `pnpm check:whatsapp` |
| [AI](#ai) | Better understanding and friendlier wording | `pnpm check:llm` |
| [SMS](#sms) | Codes by SMS, and reminders that WhatsApp could not deliver | `pnpm check:sms` |
| [Google sign-in](#google-sign-in) | Staff who prefer it | Sign in |
| [Payments](#payments) | Later | |
| [Error reports](#error-reports) | Hearing about problems first | |

## Demo online

This puts the demo with invented patients on the internet, in Bangalore. It starts fresh whenever a new version goes live.

1. Run `pnpm run secrets` and keep the output open.
2. Open [this link](https://cloud.digitalocean.com/apps/new?repo=https://github.com/Kartik-018/CareCrew/tree/main) and sign in to DigitalOcean.
3. Paste `ENCRYPTION_KEY` and `AUTH_SECRET` when it asks. Leave the other values as they are.
4. Check that the region is **Bangalore**, and deploy. The first time takes several minutes.

Anyone with the address can use the demo as any role. So keep it on the pretend AI, and never type real patient details into it.

## Hosting

The server is DigitalOcean App Platform in Bangalore. Decision 35 in `DECISIONS.md` says why. Do [Database](#database) first.

1. Copy `.do/app.yaml` to a place outside this project.
2. Run `pnpm run secrets`. In your copy, replace the two `REPLACE_ME` with `ENCRYPTION_KEY` and `AUTH_SECRET`.
3. Save `ENCRYPTION_KEY` in a password manager. **If it is lost, all patient data is lost.**
4. In DigitalOcean, choose **Create**, **App Platform**, then **GitHub**, this repository and the branch `main`. Name the app `carecrew` and choose **Bangalore**.
5. Create the app. This first try fails, because the settings are still missing. That is expected.
6. Open **Settings**, **App Spec**, **Edit**, and upload your copy. The app now builds again.
7. Open `https://your-address/api/health`. It should say `"status":"ok"` and `"plannedWork":"on_time"`.
8. Delete your copy of the file.
9. Create the clinic: open the **Console** tab of the `web` part and run `node apps/worker/dist/cli.mjs create-clinic`. It asks a few questions and prints a link with which the first administrator chooses a password.

**Your own address.** Under **Settings**, **Domains**, add for example `care.your-clinic.in` and follow the steps for the DNS record. CareCrew uses the new address by itself.

**New versions** go live only when you press **Deploy**. The tables are updated first, and if that fails, the old version stays.

## Database

1. In DigitalOcean, choose **Create**, **Databases**, **PostgreSQL 17**.
2. Choose **Bangalore (BLR1)**, so that patient data stays in India.
3. The smallest plan is enough to start. Name the cluster `carecrew-db`.

Nothing needs to be copied: `.do/app.yaml` connects it. DigitalOcean makes a backup every day and can go back to any moment in the last 7 days. The encryption key is not part of a backup.

**Another host.** CareCrew is tested with PostgreSQL 17. Set `STORE_PROVIDER=postgres` and `DATABASE_URL`, then run `pnpm db:migrate`. If the host signs its own certificate, put that certificate in `DATABASE_CA_CERT`. The user in `DATABASE_URL` must be allowed to create roles.

Always give a real clinic an empty database. CareCrew does not start as a real clinic while the demo is in it.

## Email

Any mail service with SMTP works. Zoho ZeptoMail is a good choice for messages like password links.

1. Create an account and add the domain you send from.
2. Add the DNS records it shows, and wait until the domain is verified.
3. Open the SMTP settings and copy the values:

| Variable | Value |
| --- | --- |
| `EMAIL_PROVIDER` | `smtp` |
| `SMTP_HOST` | For ZeptoMail, the server name on its SMTP page, such as `smtp.zeptomail.com` |
| `SMTP_PORT` | `587` |
| `SMTP_USER` | For ZeptoMail, `emailapikey` |
| `SMTP_PASSWORD` | For ZeptoMail, the Send Mail token |
| `EMAIL_FROM` | `Your Clinic <no-reply@your-clinic.in>` |

Check: `pnpm check:email --to you@example.com`

## WhatsApp

You need the app on a public `https` address first, because WhatsApp sends messages to it. To try it on your own phone, connect Meta's free test number to the demo: real people get real answers, and invented patients stay in the simulator.

**1. Create the app at Meta**
1. Open [Meta's app page](https://developers.facebook.com/apps) and choose **Create App**. Use the clinic's own business account.
2. Choose **Connect with customers through WhatsApp**, and select or create the business portfolio.
3. On the **API Setup** page, copy the **phone number ID** and the **account ID**.
4. Under **App settings**, **Basic**, copy the **app secret**.

**2. Create a lasting key**
1. Open [Business settings](https://business.facebook.com/latest/settings), then **System users**, and add one.
2. Choose **Assign assets**. Give it full control of the app and of the WhatsApp account.
3. Choose **Generate token** with the permissions `business_management`, `whatsapp_business_messaging` and `whatsapp_business_management`. If the token has an end date, put a reminder in your calendar a week before it.

**3. Fill in the values**

| Variable | Value |
| --- | --- |
| `CHANNEL_PROVIDER` | `whatsapp` |
| `WHATSAPP_ACCESS_TOKEN` | The token from step 2 |
| `WHATSAPP_PHONE_NUMBER_ID` | The phone number ID |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | The account ID |
| `WHATSAPP_APP_SECRET` | The app secret |
| `WHATSAPP_VERIFY_TOKEN` | From `pnpm run secrets` |
| `WHATSAPP_CLINIC_ID` | Only with several clinics: the id of the one that uses this number |

**4. Send the messages to CareCrew**
1. In the Meta app, open **Use cases**, **Customize**, **Configuration**.
2. As callback URL, enter `https://your-address/api/whatsapp`. As verify token, enter `WHATSAPP_VERIFY_TOKEN`.
3. Subscribe to `messages`, `message_template_status_update` and `template_category_update`.
4. Publish the app. Before that, Meta does not send everything.

**5. Add the clinic's own number**
1. The number must not be in use in the WhatsApp app. In WhatsApp Manager, add it and confirm it with the code.
2. Put its phone number ID in `WHATSAPP_PHONE_NUMBER_ID`.
3. Run `pnpm whatsapp:connect --pin 123456` with 6 digits of your own, and write them down. This registers the number and asks WhatsApp to keep the messages in India. WhatsApp allows that only before a number is registered.
4. Add a payment method in WhatsApp Manager, and start the business verification that Meta asks for.

**6. Check, and send the templates**
1. `pnpm check:whatsapp --to` and your own number. Write to the clinic's number first, because a test message only arrives within 24 hours after that.
2. `pnpm templates:sync`, or **Send to WhatsApp and check** on the Templates page. WhatsApp usually decides within a day. Until then, reminders wait for staff.

If WhatsApp did not agree to keep messages in India for the clinic's own number, it was already registered. Meta explains how to [remove the registration and switch it on](https://developers.facebook.com/documentation/business-messaging/whatsapp/local-storage).

## AI

1. Open the [Claude Console](https://platform.claude.com) and create an account for the business.
2. Add credit, and set a monthly spending limit.
3. Create an API key.

| Variable | Value |
| --- | --- |
| `LLM_PROVIDER` | `anthropic` |
| `ANTHROPIC_API_KEY` | The key |
| `ANTHROPIC_MODEL` | `claude-opus-5-6`, or another name from `.env.example` |

Check: `pnpm check:llm` (it costs a few rupees)

The safety rules stay in front of the AI and cannot be switched off. Names and numbers are masked before a message goes to the AI, but the text can still describe an illness. Read the AI section of `PRIVACY.md` before you connect it for a real clinic.

## SMS

Indian rules (DLT) require every SMS text to be registered. This can take several days.

1. Register the clinic on a DLT portal, for example that of a mobile operator. Then register a sender name (header).
2. Register these texts as "service implicit". `{#var#}` stands for a value:
   - `{#var#} is your code to open your report. It is valid for 10 minutes. Do not share it.`
   - `Reminder from {#var#}: your visit is at {#var#}. Questions? Call {#var#}.` (optional)
3. Create an account at [MSG91](https://msg91.com) and add the approved sender name and texts. In the first text, write `##OTP##` for the value. In the second, write `##clinic##`, `##time##` and `##phone##`, in this order.
4. Copy the **authkey** and the template IDs.

| Variable | Value |
| --- | --- |
| `SMS_PROVIDER` | `msg91` |
| `MSG91_AUTH_KEY` | The authkey |
| `MSG91_TEMPLATE_ID` | The ID of the code text |
| `MSG91_REMINDER_TEMPLATE_ID` | The ID of the reminder text (optional) |

Check: `pnpm check:sms --to` and your own number. It costs one SMS.

Error `418` means that MSG91 does not know the server's address. Add the address to the authkey's list. DigitalOcean gives an app a fixed address as a paid option. Without one, IP security for this authkey has to be off, so keep the key very safe.

## Google sign-in

Only people on the clinic's staff list can use it.

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients), create a client of the type **Web application**.
2. As authorised redirect URI, enter `https://your-address/api/auth/callback/google`.
3. Copy the values to `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

## Payments

There is nothing to do yet. In the demo, payments are pretended. A real clinic's payment page shows the amount and asks the patient to pay at the clinic, and staff mark the bill as paid. A payment service can be added in the code later, through `PaymentProvider` in `packages/office/src/payments.ts`.

## Error reports

1. In Slack or Google Chat, create an incoming webhook for a channel, and put its address in `ERROR_WEBHOOK_URL`. A note says what failed and where in the code. It never contains patient data.
2. Let a monitoring service open `https://your-address/api/health` every few minutes. DigitalOcean has one under **Monitoring**, **Uptime**. If the answer contains `"plannedWork":"late"`, the worker has stopped and reminders are not going out.

## Before the first real patient

- [ ] A lawyer has checked the consent texts, the privacy notice and the storage times.
- [ ] The clinic has agreements with every service that handles patient data: hosting, WhatsApp, AI, SMS and email.
- [ ] The set-up guide in CareCrew shows every step as done, with the right emergency numbers.
- [ ] You wrote "chest pain" from your own phone. The answer with 112 came at once, and staff saw the red alert.
- [ ] Everyone who works at the front desk knows what to do when the red alert appears.
- [ ] You downloaded a backup under **Settings**, **Data and backup**, and restored it once.
- [ ] `ENCRYPTION_KEY` is in a password manager that two people can open.
