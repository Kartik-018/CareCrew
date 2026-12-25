import type { Page } from '@playwright/test';
import { enterAs, expect, openAs, test } from './helpers';

const DEMO_PASSWORD = 'neem-tree-demo';
const NEW_PASSWORD = 'mango river 47 lamp';

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
async function choosePassword(page: Page, password: string): Promise<void> {
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('New password again').fill(password);
  await page.getByRole('button', { name: 'Save password' }).click();
}

test('nobody sees the clinic without signing in', async ({ page }) => {
  await page.goto('/bills?show=paid');
  await expect(page.getByRole('heading', { name: 'Try the demo' })).toBeVisible();
  await signIn(page, 'billing@demo-clinic.example', 'not the password');
  await expect(page.getByText('The email or password is not right.')).toBeVisible();
  await signIn(page, 'billing@demo-clinic.example', DEMO_PASSWORD);
  // Back on the page that was asked for.
  await expect(page).toHaveURL(/\/bills\?show=paid$/);
  await page.goto('/sign-in');
  await expect(page).toHaveURL(/\/home$/);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  for (const path of ['/home', '/patients', '/simulator', '/settings/data/backup', '/reports/x/file']) {
    const answer = await page.request.get(path);
    expect(new URL(answer.url()).pathname, path).toBe('/sign-in');
  }
  // A made-up cookie passes the first look, but not the real check.
  await page.context().addCookies([{ name: 'carecrew.session_token', value: 'made.up', url: page.url() }]);
  for (const path of ['/patients', '/settings/data/backup']) {
    const answer = await page.request.get(path);
    expect(new URL(answer.url()).pathname, path).toBe('/sign-in');
  }
  const origin = new URL(page.url()).origin;
  expect((await page.request.post('/settings/data/backup', { headers: { origin }, data: 'x' })).status()).toBe(401);
  await page.goto('/sign-in?next=https://example.com/');
  await page.getByRole('button', { name: /^Nurse/ }).click();
  await expect(page).toHaveURL(`${origin}/home`);
});

test('a forgotten password is replaced with a link that works once', async ({ page, context }) => {
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  // The page before also has a field called "Email".
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
  await page.getByLabel('Email').fill('nurse@demo-clinic.example');
  await page.getByRole('button', { name: 'Send the link' }).click();
  await page.getByRole('link', { name: 'Open the demo inbox' }).click();
  await expect(page.getByText('To nurse@demo-clinic.example')).toBeVisible();
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: /set-password/ }).first().click()]);
  await choosePassword(tab, 'password123');
  await expect(tab.getByText('This is too easy to guess.')).toBeVisible();
  await choosePassword(tab, NEW_PASSWORD);
  await expect(tab.getByText('Your new password is saved.')).toBeVisible();
  const link = tab.url();
  await tab.close();
  await page.goto(link);
  await expect(page.getByText('This link has ended or was already used.')).toBeVisible();

  await page.goto('/sign-in');
  await signIn(page, 'nurse@demo-clinic.example', NEW_PASSWORD);
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/account');
  await page.getByLabel('Current password').fill(NEW_PASSWORD);
  await choosePassword(page, DEMO_PASSWORD);
  await expect(page.getByText('Your password is changed.')).toBeVisible();
  await page.goto('/clinical');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('an administrator adds a person, who chooses a password and is out as soon as they are blocked', async ({ page, browser }) => {
  await openAs(page, 'Admin', '/settings/staff');
  await page.locator('summary').filter({ hasText: 'Add a person' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Add a person' }) });
  await form.getByLabel('Name').fill('Tara Demo');
  await form.getByLabel('Email').fill('tara@demo-clinic.example');
  await form.locator('select[name=role]').selectOption({ label: 'Billing' });
  await form.getByRole('button', { name: 'Add a person' }).click();
  const link = await page.getByText(/\/set-password\?token=/).textContent();

  const context = await browser.newContext();
  const tara = await context.newPage();
  await tara.goto(link ?? '');
  await choosePassword(tara, NEW_PASSWORD);
  await tara.getByRole('link', { name: 'Sign in' }).click();
  await signIn(tara, 'tara@demo-clinic.example', NEW_PASSWORD);
  await expect(tara).toHaveURL(/\/home$/);
  await tara.goto('/clinical');
  await expect(tara.getByText('Your role does not include this page.')).toBeVisible();

  const person = page.getByRole('listitem').filter({ hasText: 'tara@demo-clinic.example' });
  await person.getByText('Tara Demo').click();
  await person.getByLabel(/^Can sign in/).uncheck();
  await person.getByRole('button', { name: 'Save' }).click();
  await expect(person.getByText('Saved', { exact: true })).toBeVisible();
  await tara.goto('/bills');
  await expect(tara).toHaveURL(/\/sign-in/);
  await context.close();
});

test('each role enters the demo with one click', async ({ page }) => {
  for (const role of ['Receptionist', 'Nurse', 'Doctor', 'Billing', 'Manager', 'Admin']) {
    await enterAs(page, role);
    await expect(page.getByLabel('View demo as')).toHaveValue(role.toLowerCase());
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
  }
});
