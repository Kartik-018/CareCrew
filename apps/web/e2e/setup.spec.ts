import { readFile } from 'node:fs/promises';
import { expect, openAs, openSimulator, test, viewAs, write } from './helpers';

test('changes to an agent work at once, and held messages can be approved together', async ({ page }) => {
  await openAs(page, 'Manager', '/agents');
  await expect(page.getByRole('button', { name: /^(Safety|Supervisor): Turn off/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Front desk: Turn off' }).click();
  await expect(page.getByRole('button', { name: 'Front desk: Turn on' })).toBeVisible();
  await openSimulator(page);
  await write(page, 'clinic ka address bhejo');
  await expect(page.getByRole('log')).toContainText('Hamari team ka ek member');
  await expect(page.getByRole('log')).not.toContainText('Example Road');

  await page.goto('/agents/front_desk');
  await page.getByText('This agent works').click();
  await page.getByText('Ask first').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await openSimulator(page);
  await write(page, 'clinic ka address kya hai');
  await expect(page.getByText('Needs approval')).toBeVisible();
  await page.goto('/approvals');
  await page.getByRole('button', { name: 'Approve these' }).click();
  await page.getByRole('button', { name: 'Yes, send' }).click();
  await expect(page.getByText('1 message sent. Nothing is left.')).toBeVisible();
  await page.goto('/simulator');
  await expect(page.getByRole('log')).toContainText('Example Road');
  await page.goto('/agents/front_desk');
  await page.getByText('Send everyday messages').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
});

test('patients get the new knowledge and only approved wording', async ({ page }) => {
  await openAs(page, 'Manager', '/knowledge');
  await page.getByText('Add an entry').click();
  await page.getByLabel('Title').first().fill('Physiotherapy');
  await page.getByLabel('Price in rupees').first().fill('450');
  await page.getByLabel('Answer').first().fill('Physiotherapy is by appointment.');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await expect(page.getByRole('heading', { name: 'Physiotherapy' })).toBeVisible();
  await openSimulator(page);
  await write(page, 'what services do you have');
  await expect(page.getByRole('log')).toContainText('Physiotherapy: ₹450');

  await page.goto('/templates');
  const template = page.locator('#report_ready');
  await template.getByText('Change the wording').click();
  await template.getByLabel('New wording').fill('Your report is ready at {{1}}');
  await template.getByRole('button', { name: 'Send for approval' }).click();
  await expect(template.getByText('Keep each value, such as {{1}}')).toBeVisible();
  await template.getByLabel('New wording').fill('Hello! {{1}} has your report. Reply REPORT to get it safely.');
  await template.getByRole('button', { name: 'Send for approval' }).click();
  await expect(template.getByText('The old one is used until then.')).toBeVisible();
  await expect(template.getByText('Your report from')).toBeVisible();
  await template.getByRole('button', { name: 'Approve as WhatsApp' }).click();
  await expect(template.getByText('Your report from')).toHaveCount(0);
  await expect(template.locator('p[lang]').first()).toContainText('has your report.');
});

test('a doctor’s day off warns about booked visits, and Settings keep other roles out', async ({ page }) => {
  await openAs(page, 'Admin', '/settings/doctors');
  const doctor = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Dr. Anika Rao' }) });
  await doctor.getByText('Edit').click();
  const day = await doctor.getByLabel('Day off').getAttribute('min');
  if (!day) throw new Error('The earliest day is missing');
  // One of the next days always has a booked visit in the demo data.
  for (let offset = 0; offset < 8; offset++) {
    await doctor.getByLabel('Day off').fill(new Date(Date.parse(day) + offset * 86_400_000).toISOString().slice(0, 10));
    await doctor.getByRole('button', { name: 'Add day' }).click();
  }
  await doctor.getByRole('button', { name: 'Save' }).click();
  await expect(doctor.getByText(/^Saved\. \d+ booked visits? (is|are) now on/)).toBeVisible();
  const added = doctor.getByRole('button', { name: /^Remove \w+, \d+ \w+,? \d+$/ });
  while ((await added.count()) > 0) await added.first().click();
  await doctor.getByRole('button', { name: 'Save' }).click();
  await expect(doctor.getByText('Saved', { exact: true })).toBeVisible();

  await viewAs(page, 'Receptionist');
  for (const path of ['/agents', '/agents/safety', '/knowledge', '/templates', '/settings', '/settings/staff', '/settings/data', '/privacy', '/privacy/log', '/logs', '/logs/jobs', '/onboarding']) {
    await page.goto(path);
    await expect(page.getByText('Your role does not include this page.')).toBeVisible();
  }
  expect((await page.request.get('/settings/data/backup')).status()).toBe(403);
});

test('an administrator answers data requests', async ({ page }) => {
  await openAs(page, 'Receptionist', '/patients');
  await page.getByText('Add a patient', { exact: true }).click();
  await page.getByLabel('Full name').fill('Erase Demo');
  await page.getByLabel('WhatsApp number').fill('10009 90077');
  await page.getByRole('button', { name: 'Add patient' }).click();
  await expect(page.getByRole('heading', { name: 'Erase Demo' })).toBeVisible();
  const patientPath = new URL(page.url()).pathname;
  await page.getByText('Data request', { exact: true }).click();
  for (const kind of ['Copy of their data', 'Erase their data']) {
    await page.getByLabel('What do they want?').selectOption({ label: kind });
    await page.getByRole('button', { name: 'Add the request' }).click();
    await expect(page.getByLabel('What do they want?')).toHaveValue('export');
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  }

  await openAs(page, 'Admin', '/privacy');
  // An administrator sees the name masked, so the card is found by what was asked.
  await expect(page.getByText('Erase Demo')).toHaveCount(0);
  const card = (kind: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: kind }) });
  const [download] = await Promise.all([page.waitForEvent('download'), card('Copy of their data').getByRole('link', { name: 'Download the data' }).click()]);
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toMatchObject({ patient: { name: 'Erase Demo', phone: '+911000990077' } });
  await card('Copy of their data').getByLabel('What was done?').fill('Given to the patient on paper.');
  await card('Copy of their data').getByRole('button', { name: 'Mark as done' }).click();
  await expect(page.getByText('Given to the patient on paper.')).toBeVisible();

  const erase = card('Erase their data');
  await expect(erase.getByLabel('Keep until')).not.toHaveValue('');
  await erase.getByRole('button', { name: 'Erase now' }).click();
  await erase.getByRole('button', { name: 'Yes, erase it' }).click();
  // The finished request stays as proof, without a name.
  await expect(erase.getByText('Done', { exact: true })).toBeVisible();
  await expect(erase.getByRole('button')).toHaveCount(0);
  await page.goto('/privacy/log?action=delete');
  await expect(page.getByText("Erased at the patient's request")).toBeVisible();
  await openAs(page, 'Receptionist', '/patients?q=Erase');
  await expect(page.getByText('No patients found.')).toBeVisible();
  expect((await page.request.get(patientPath)).status()).toBe(404);
});

test('the demo starts again, and a backup brings the earlier data back', async ({ page }) => {
  await openAs(page, 'Admin', '/knowledge');
  await page.getByText('Add an entry').click();
  await page.getByLabel('Title').first().fill('Before the backup');
  await page.getByLabel('Answer').first().fill('Kept in the backup.');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await expect(page.getByRole('heading', { name: 'Before the backup' })).toBeVisible();

  await page.goto('/settings/data');
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download a backup' }).click()]);
  expect(backup.suggestedFilename()).toMatch(/^carecrew-backup-\d{4}-\d\d-\d\d\.enc$/);
  const content = await readFile(await backup.path());
  expect(content.toString()).not.toContain('Before the backup');

  await page.getByRole('button', { name: 'Start again' }).click();
  await page.getByRole('button', { name: 'Yes, start again' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.goto('/knowledge');
  await expect(page.getByRole('heading', { name: 'ECG' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Before the backup' })).toHaveCount(0);

  await page.goto('/settings/data');
  await page.getByLabel('Backup file').setInputFiles({ name: 'backup.enc', mimeType: 'application/octet-stream', buffer: content });
  await page.getByRole('button', { name: 'Put it back' }).click();
  await page.getByRole('button', { name: 'Yes, replace it' }).click();
  await expect(page.getByText(/^Done\. This backup was made on/)).toBeVisible();
  await page.goto('/knowledge');
  await expect(page.getByRole('heading', { name: 'Before the backup' })).toBeVisible();
});
