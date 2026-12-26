# CareCrew privacy

What CareCrew stores about people, where, why, for how long and who can see it. It is written for the clinic and its lawyer. It describes what the software does. It is not legal advice, and it is not the notice that patients read.

The clinic decides why and how patient data is used, so the law on personal data (the Digital Personal Data Protection Act, 2023) sees the clinic as responsible. CareCrew is its tool. The duties of that Act for clinics start in May 2027. CareCrew is built to meet them from the first day.

## In short

- Patient data is encrypted before it is saved. Without the clinic's key nobody can read it, including the host.
- Nothing about health is shared until the patient has confirmed who they are.
- Staff see only what their role needs, and every look is recorded.
- Patients can stop all messages with one word, get a copy of their data and have it erased.
- Records are erased by themselves after the time that the clinic sets.

## What is stored, and why

| Data | Why |
| --- | --- |
| Patient's name, phone number or WhatsApp id, language, date of birth | To answer, book and check who someone is |
| Parent or guardian of a child, with proof that they agreed | Required before any message about a child |
| Insurer's name, if given | Claims. CareCrew does not ask for a policy number |
| What the patient agreed to: purpose, exact text, channel and time | Proof of consent |
| Messages in both directions | The conversation itself, and proof of what was said |
| Visits, waiting list | Booking and reminders |
| Report files, and earlier reports the patient sends | Handing them over safely |
| The doctor's follow-up notes | Repeated to the patient word for word |
| Bills: what for, amount, due and paid dates | Payment reminders |
| Ratings and comments | Handling complaints |
| Log of what each agent did, with names, numbers, dates and links taken out | Checking the agents' work |
| Record of who saw, changed, exported or sent what | Proof of proper use, and finding a leak |
| Staff: name, email, role, sign-in times, network address and browser | Sign-in and security |

CareCrew does not store card or bank details, and it does not record calls. Voice messages and photos sent on WhatsApp are not downloaded.

## Where it is

| Place | What is there |
| --- | --- |
| Database, for a real clinic | Everything above. The recommended host keeps it in Bangalore |
| Encrypted file on one computer | The demo. All its people are invented |
| Backups by the host | The same encrypted data, for as long as the host keeps them (7 days with DigitalOcean) |
| Backup files the clinic makes | One encrypted file for each clinic. **The clinic must delete old ones itself** |

**What is encrypted.** Names, phone numbers, email addresses, dates of birth, guardians, message text, reports and other files, doctors' notes, bill descriptions and comments are encrypted one by one (AES-256-GCM). The connection to the database is encrypted too.

**What is not encrypted**, because the database has to sort or search by it: visit times and the doctor's id, amounts, dates, statuses, ratings, the clinic's own texts, and the names and email addresses of staff in the sign-in tables. So someone who had the database without the key could see that an unnamed person visited a certain doctor on a certain day, but not who.

The key (`ENCRYPTION_KEY`) is not in the database or in any backup. If it is lost, the data is lost.

## Who else receives data

Each of these is off until the clinic connects it, and each needs an agreement with the clinic.

| Service | Receives | Keeps it |
| --- | --- | --- |
| WhatsApp (Meta) | The patient's number and the messages | CareCrew asks WhatsApp to store them in India. While they are being processed, for [up to 60 minutes](https://developers.facebook.com/documentation/business-messaging/whatsapp/local-storage), they can be elsewhere |
| Anthropic (AI, outside India) | The text of a message and a few earlier ones, without the patient's and guardian's names, numbers, dates and links. **What the patient writes about their health is in it** | 30 days with the standard model. For no storage, the clinic needs a zero data retention agreement and `ANTHROPIC_MODEL=claude-opus-5-5` |
| MSG91 (SMS) | The phone number with a code, or the clinic's name and the time of a visit | According to its own terms |
| Email service | Staff addresses and password links. Never patient data | According to its own terms |
| DigitalOcean (host) | The encrypted database, and the running app | Until deleted |
| Error reports, if set up | The kind of error and where in the code. Never message text | According to its own terms |

Names that CareCrew does not know, such as a neighbour mentioned in a message, are not taken out before the AI reads it.

## How long

| Data | Kept for |
| --- | --- |
| Patient records, messages, logs, record of use | Three years after the last contact by default. The clinic can choose another time, but at least one year. Erased every night by itself |
| Patients with a booked visit or an unpaid bill | Until that is settled |
| Bills and consents of an erased patient | Kept without a name, for the accounts and as proof |
| Link to a report | 1 day |
| Links to pay or to fill in a form | 7 days |
| Code by SMS | 10 minutes. After it is used, the patient counts as confirmed for 30 minutes |
| Staff sign-in | 12 hours |

The three years follow the medical council's rule for hospital records. The one-year minimum comes from [rule 8 of the DPDP Rules](https://www.dpdpa.com/dpdparules/rule8.html). The clinic's lawyer should confirm both.

## Who sees what

| Role | Patients | Medical messages and notes | Reports | Bills | Other |
| --- | --- | --- | --- | --- | --- |
| Receptionist | Yes | No | Only the status | No | Inbox, calendar, approvals |
| Nurse | Yes | Yes | Yes | No | Clinical inbox |
| Doctor | Only their own | Only their own | Only their own | No | Clinical inbox, follow-ups |
| Billing | Yes | No | No | Yes | |
| Manager | Names and numbers hidden | No | No | No | Numbers, approvals, feedback, agents |
| Admin | Names and numbers hidden | Only in the agent log, without names and numbers | No | No | Staff, settings, privacy, logs, backups |

- **An emergency is the exception.** Every role can see an open alert and call the patient, because whoever sees it first must act. After it is closed, only doctors and nurses can read the message.
- An administrator can download a patient's data for a request, and a backup of the whole clinic. Both are recorded.
- Whoever runs the server and has the key can read everything. Give that access to as few people as possible.

## What patients can ask for

| Request | How |
| --- | --- |
| Stop | They write STOP, in any of the three languages. Everything stops at once, including reminders already planned. An emergency is still answered |
| Offers yes or no | Asked separately from messages about their care. Offers never mention health |
| A copy | Staff add a request on the patient's page. An administrator checks who is asking and downloads the file |
| A correction | The same way. Staff correct the details |
| Erasure | The same way. The administrator sees whether the law still needs the record, and either erases it now or sets the day |

Erasure also removes report files and log entries about the patient. A backup made earlier still holds them, encrypted, until that file is deleted. If such a backup is put back into the same clinic, patients erased since then stay erased.

## Children

For anyone under 18, a parent or guardian must agree first. They confirm with a code sent by SMS, and CareCrew keeps who agreed and when. Messages then go only to that guardian.

## If something goes wrong

The Privacy page has a plan with the times to keep: CERT-In within 6 hours, the patients without delay, and from 13 May 2027 the Data Protection Board, with all details [within 72 hours](https://www.dpdpa.com/dpdparules/rule7.html). The record of use shows who opened what.

## Questions for the clinic's lawyer

1. Are three years right for these records in your state?
2. Is it right that messages from people who wrote STOP, and from children before a guardian agrees, are still checked for emergencies, also by the AI service?
3. May message text about health go to an AI service outside India with names and numbers taken out? If not, leave `LLM_PROVIDER=mock`. CareCrew then works with its rules alone.
4. Are the consent texts and the clinic's own privacy notice complete?
