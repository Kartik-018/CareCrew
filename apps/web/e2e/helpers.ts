import { expect, test as base, type Locator, type Page } from '@playwright/test';

/** Every test also fails if the page logs an error. */
export const test = base.extend<{ noErrors: void }>({
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Signs in with one click, as visitors of the demo do. */
export async function enterAs(page: Page, role: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: new RegExp(`^${role}`) }).click();
  await expect(page).toHaveURL(/\/home$/);
}

export async function viewAs(page: Page, role: string): Promise<void> {
  await page.getByLabel('View demo as').selectOption({ label: role });
  await expect(page.getByLabel('View demo as')).toBeEnabled();
}

export async function openAs(page: Page, role: string, path: string): Promise<void> {
  if (await isSignedIn(page)) {
    await page.goto('/home');
    await viewAs(page, role);
  } else {
    await enterAs(page, role);
  }
  await page.goto(path);
}

/** Sends a message from the simulator phone, as the patient. */
export async function write(page: Page, text: string): Promise<void> {
  await page.getByLabel('Type a message as the patient').fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('log').getByText(text, { exact: true })).toBeVisible();
}

const isSignedIn = async (page: Page) => (await page.context().cookies()).some(({ name }) => name.includes('session'));

export async function openSimulator(page: Page): Promise<void> {
  if (!(await isSignedIn(page))) await enterAs(page, 'Receptionist');
  await page.goto('/simulator');
  await expect(page.getByRole('button', { name: 'New patient' })).toBeEnabled();
}

/** Finds a patient in a form and chooses the first match. */
export async function choosePatient(form: Page | Locator, name: string): Promise<void> {
  await form.getByLabel('Patient', { exact: true }).fill(name);
  await form.getByRole('list', { name: 'Matching patients' }).getByRole('button').first().click();
}

/** Drags with real mouse steps, because browsers accept a drop only after the pointer has moved over the target. */
export async function drag(page: Page, from: Locator, to: Locator): Promise<void> {
  const [start, end] = [await from.boundingBox(), await to.boundingBox()];
  if (!start || !end) throw new Error('Both ends of the drag must be on the page');
  await page.mouse.move(start.x + 40, start.y + 14);
  await page.mouse.down();
  await page.mouse.move(start.x + 50, start.y + 30, { steps: 3 });
  await page.mouse.move(end.x + 20, end.y + 20, { steps: 6 });
  await page.mouse.move(end.x + 22, end.y + 21);
  await page.mouse.up();
}
