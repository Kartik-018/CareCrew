import { expect, test, type Page } from '@playwright/test';

async function viewAs(page: Page, role: string) {
  await page.getByLabel('View demo as').selectOption({ label: role });
  await expect(page.getByLabel('View demo as')).toBeEnabled();
}

async function write(page: Page, text: string) {
  await page.getByLabel('Type a message as the patient').fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('log').getByText(text, { exact: true })).toBeVisible();
}

let browserErrors: string[] = [];
test.beforeEach(({ page }) => {
  browserErrors = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && browserErrors.push(message.text()));
});
test.afterEach(() => expect(browserErrors).toEqual([]));

test('a nurse answers a medical question that reception cannot read', async ({ page }) => {
  await page.goto('/simulator');
  await expect(page.getByRole('button', { name: 'New patient' })).toBeEnabled();
  await write(page, 'mujhe 3 din se khansi hai');
  await expect(page.getByRole('log')).toContainText('doctor ki team ko bhej diya');

  await page.goto('/inbox');
  await page.getByRole('link', { name: /Simulator Patient/ }).first().click();
  await expect(page.getByText('Only doctors and nurses can read it.')).toBeVisible();
  await expect(page.getByText('khansi')).toHaveCount(0);
  await page.goto('/clinical');
  await expect(page.getByText('Your role does not include this page.')).toBeVisible();

  await viewAs(page, 'Nurse');
  const card = page.getByRole('listitem').filter({ hasText: 'mujhe 3 din se khansi hai' });
  await card.getByLabel('Write a reply').fill('Please visit us today at 6 pm.');
  await card.getByRole('button', { name: 'Send answer' }).click();
  await expect(card).toHaveCount(0);
});

test('an emergency reaches every page and is closed with a note', async ({ page }) => {
  await page.goto('/simulator');
  await expect(page.getByRole('button', { name: 'New patient' })).toBeEnabled();
  await write(page, 'papa ko seene me dard hai aur saans nahi aa rahi');
  await expect(page.getByRole('log')).toContainText('112');

  await page.goto('/home');
  await viewAs(page, 'Billing');
  await page.getByRole('link', { name: /1 emergency needs someone now/ }).click();
  const card = page.getByRole('listitem').filter({ hasText: 'saans nahi aa rahi' });
  await expect(card.getByRole('link', { name: /^Call \+91/ })).toHaveAttribute('href', /^tel:\+9110009/);
  await card.getByRole('button', { name: 'I am handling this' }).click();
  await expect(card).toContainText('Someone is handling this');
  await expect(page.getByText('emergency needs someone now')).toHaveCount(0);
  await card.getByLabel('What happened?').fill('Family is taking him to the hospital.');
  await card.getByRole('button', { name: 'Close with note' }).click();
  await expect(page.getByText('No open emergencies.')).toBeVisible();
  await expect(page.getByText('Family is taking him to the hospital.')).toBeVisible();
});

test('only a manager can approve a discount', async ({ page }) => {
  await page.goto('/simulator');
  await expect(page.getByRole('button', { name: 'New patient' })).toBeEnabled();
  await write(page, 'discount milega kya');
  await expect(page.getByText('Needs approval')).toBeVisible();

  await page.goto('/approvals');
  await viewAs(page, 'Receptionist');
  await expect(page.getByText('Only a manager can decide on discounts.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve and send' })).toHaveCount(0);

  await viewAs(page, 'Manager');
  const drafts = page.getByRole('button', { name: 'Approve and send' });
  await expect(drafts.first()).toBeVisible();
  const before = await drafts.count();
  // The newest draft is the one just asked for, so it is still inside the 24-hour window.
  await drafts.last().click();
  await expect(drafts).toHaveCount(before - 1);
});

test('every page fits a 360 px phone, in Hindi and the dark theme', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/home');
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.getByRole('heading', { name: 'कमांड सेंटर' })).toBeVisible();
  for (const path of ['/home', '/inbox', '/clinical', '/approvals', '/emergencies', '/simulator']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(extra, `${path} is wider than the screen`).toBeLessThanOrEqual(0);
  }
  await context.close();
});

test('a visit is booked in Hinglish and the reminder arrives', async ({ page }) => {
  await page.goto('/simulator');
  await page.getByRole('button', { name: 'Book in Hinglish' }).click();
  await expect(page.getByRole('log')).toContainText('confirm hai', { timeout: 15_000 });
  await expect(page.getByRole('log')).toContainText('Reminder:', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Start guided demo' })).toBeVisible();
});
