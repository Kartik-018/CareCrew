import { choosePatient, drag, expect, openAs, openSimulator, test, write } from './helpers';

const pdf = (bytes: number) => ({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(bytes, 32)]) });

test('reception books, drags, moves and cancels a visit', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1600 });
  await openAs(page, 'Receptionist', '/calendar');
  // Tomorrow, or the next day the clinic is open, so every time is still ahead.
  const freeTimes = page.getByRole('button', { name: /^Book / });
  const day = page.getByRole('main').getByText(/^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, /);
  do {
    const shown = (await day.textContent()) ?? '';
    await page.getByRole('link', { name: 'Next day' }).click();
    await expect(day).not.toHaveText(shown);
  } while ((await freeTimes.count()) < 5);

  await freeTimes.first().click();
  const dialog = page.getByRole('dialog');
  await choosePatient(dialog, 'Kabir');
  await dialog.getByRole('button', { name: 'Book visit' }).click();
  await expect(dialog).toHaveCount(0);
  const visit = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Cancel visit' }) }).filter({ hasText: 'Kabir' }).first();
  await expect(visit).toBeVisible();

  const time = visit.getByText(/^\d+:\d\d (am|pm)$/);
  const before = await time.textContent();
  await drag(page, visit, freeTimes.nth(2));
  await expect(time).not.toHaveText(before ?? '');

  const dragged = await time.textContent();
  await visit.getByRole('button', { name: 'Move' }).click();
  await page.getByRole('button', { name: /^Move to / }).first().click();
  await expect(time).not.toHaveText(dragged ?? '');

  await visit.getByRole('button', { name: 'Cancel visit' }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(visit).toHaveCount(0);
});

test('reception adds a patient, and a doctor cannot see them', async ({ page }) => {
  await openAs(page, 'Receptionist', '/patients');
  await page.getByText('Add a patient', { exact: true }).click();
  await page.getByLabel('Full name').fill('Walkin Demo');
  await page.getByLabel('WhatsApp number').fill('10009 90001');
  await page.getByRole('button', { name: 'Add patient' }).click();
  await expect(page.getByRole('heading', { name: 'Walkin Demo' })).toBeVisible();
  await page.getByRole('button', { name: 'Record that they withdraw' }).click();
  await expect(page.getByText('Messages stopped')).toBeVisible();

  await openAs(page, 'Doctor', '/patients?q=Walkin');
  await expect(page.getByText('No patients found.')).toBeVisible();
});

test('a report reaches the patient only after an identity check', async ({ page, context }) => {
  await openSimulator(page);
  await page.getByRole('button', { name: 'Get a report' }).click();
  const link = page.getByRole('log').getByRole('link', { name: /\/r\// });
  await expect(link).toBeVisible({ timeout: 20_000 });
  const [patientPage] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await expect(patientPage.getByRole('heading', { name: 'Your report' })).toBeVisible();
  // Patients never see the staff navigation.
  await expect(patientPage.getByLabel('View demo as')).toHaveCount(0);
  const file = await patientPage.request.get(`${patientPage.url()}/file`);
  expect(file.headers()).toMatchObject({ 'content-type': 'application/pdf', 'cache-control': 'private, no-store' });

  await openAs(page, 'Nurse', '/reports');
  await expect(page.getByRole('heading', { name: /^Opened/ })).toBeVisible();
});

test('a patient fills in the form with a large earlier report, and pays a bill', async ({ page, context }) => {
  await openSimulator(page);
  await write(page, 'kal shaam skin doctor ka appointment chahiye');
  await write(page, '1');
  const [form] = await Promise.all([context.waitForEvent('page'), page.getByRole('log').getByRole('link', { name: /\/f\// }).click()]);
  await form.getByLabel("Patient's full name").fill('Form Demo');
  await form.getByLabel('Date of birth').fill('1990-08-15');
  await form.getByLabel(/^Earlier reports/).setInputFiles(pdf(3_000_000));
  await form.getByRole('button', { name: 'Send' }).click();
  await expect(form.getByText('Thank you. We have your details.')).toBeVisible();

  await openAs(page, 'Billing', '/bills');
  await page.getByText('Add a bill', { exact: true }).click();
  await choosePatient(page, 'Form Demo');
  await page.getByLabel('What is it for?').fill('Consultation');
  await page.getByLabel('Amount in rupees').fill('451');
  await page.getByRole('button', { name: 'Add bill' }).click();
  const bill = page.getByRole('listitem').filter({ hasText: '₹451' });
  await bill.getByRole('button', { name: 'Send reminder' }).click();
  await expect(bill.getByText('1 reminder sent')).toBeVisible();

  await page.goto('/simulator');
  const [payment] = await Promise.all([context.waitForEvent('page'), page.getByRole('log').getByRole('link', { name: /\/pay\// }).click()]);
  await payment.getByRole('button', { name: 'Pay now' }).click();
  await expect(payment.getByText('Paid. Thank you.')).toBeVisible();
  await page.goto('/bills');
  await expect(bill.getByText('Paid', { exact: true })).toBeVisible();

  await openAs(page, 'Nurse', '/patients?q=Form%20Demo');
  await page.getByRole('link', { name: /Form Demo/ }).click();
  await expect(page.getByRole('link', { name: /report\.pdf/ })).toBeVisible();
});

test('a doctor schedules a reminder and a manager settles a complaint', async ({ page }) => {
  await openAs(page, 'Doctor', '/care');
  await page.getByText('Add a follow-up or reminder').click();
  await choosePatient(page, 'demo');
  await page.getByLabel('Type').selectOption({ label: "Doctor's reminder" });
  await page.getByLabel('Your words to the patient').fill('Please bring your walking diary.');
  await page.getByRole('button', { name: 'Schedule' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Please bring your walking diary.' })).toBeVisible();

  await openAs(page, 'Manager', '/feedback');
  await page.getByLabel('What did you do about it?').first().fill('Called and said sorry.');
  await page.getByRole('button', { name: 'Mark resolved' }).first().click();
  await expect(page.getByText('What we did: Called and said sorry.')).toBeVisible();
});
