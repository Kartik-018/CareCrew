import type { Page } from '@playwright/test';
import { choosePatient, expect, openAs, openSimulator, test, write } from './helpers';
import { keepPicture, problemsOn, SCREENS } from './screens';

const LANGUAGE_COOKIE = 'carecrew-language';

/** The newest link of this kind on the phone in the simulator. */
async function linkOnPhone(page: Page, path: RegExp): Promise<string> {
  const link = page.getByRole('log').getByRole('link', { name: path }).last();
  await expect(link).toBeVisible({ timeout: 20_000 });
  return (await link.getAttribute('href')) ?? '';
}

test('a private link opens in the language of the patient', async ({ page, browser }) => {
  await openSimulator(page);
  await page.getByRole('button', { name: 'New patient' }).click();
  await write(page, 'कल शाम स्किन डॉक्टर का अपॉइंटमेंट चाहिए');
  await write(page, '1');
  const link = await linkOnPhone(page, /\/f\//);

  const phone = await browser.newContext();
  const form = await phone.newPage();
  await form.goto(link);
  await expect(form.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(form.getByRole('heading', { name: 'आपकी विज़िट से पहले' })).toBeVisible();
  // Their own choice comes first.
  await form.getByRole('button', { name: 'English' }).click();
  await expect(form.getByRole('heading', { name: 'Before your visit' })).toBeVisible();
  // A link that does not work says nothing about anybody, not even a language.
  await form.context().clearCookies();
  await form.goto(`${link.slice(0, -1)}${link.endsWith('0') ? '1' : '0'}`);
  await expect(form.getByRole('heading', { name: 'This link does not work any more' })).toBeVisible();
  await phone.close();

  // Staff with a browser in Hindi start in Hindi.
  const desk = await browser.newContext({ locale: 'hi-IN' });
  const signIn = await desk.newPage();
  await signIn.goto('/sign-in');
  await expect(signIn.locator('html')).toHaveAttribute('lang', 'hi');
  await desk.close();
});

test('every page without a sign-in works for everyone', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await openSimulator(page);
  await page.getByRole('button', { name: 'Get a report' }).click();
  const report = await linkOnPhone(page, /\/r\//);
  await page.getByRole('button', { name: 'New patient' }).click();
  await write(page, 'kal shaam skin doctor ka appointment chahiye');
  await write(page, '1');
  const form = await linkOnPhone(page, /\/f\//);

  const found: string[] = [];
  for (const { name, viewport, colorScheme, isHindi } of SCREENS) {
    const context = await browser.newContext({ viewport, colorScheme, reducedMotion: 'reduce' });
    await context.addCookies([{ name: LANGUAGE_COOKIE, value: isHindi ? 'hi' : 'en', url: page.url() }]);
    const visitor = await context.newPage();
    visitor.on('pageerror', (error) => found.push(`${visitor.url()} fails: ${error.message}`));
    const check = async (what: string) => {
      for (const problem of await problemsOn(visitor)) found.push(`${what} (${name}) ${problem}`);
      await keepPicture(visitor, `${isHindi ? 'phone' : 'desktop'}-public-${what}`);
    };
    for (const [what, address] of Object.entries({ 'sign-in': '/sign-in', forgot: '/forgot-password', 'old password link': '/set-password?token=x', 'mail of the demo': '/demo-inbox', 'old link': '/r/demo-clinic.x', report })) {
      await visitor.goto(address);
      await check(what);
    }

    // With the part for a parent open, and then sent by the second visitor.
    await visitor.goto(form);
    await visitor.locator('input[name=birthDate]').fill('2020-08-15');
    await expect(visitor.locator('input[name=guardianName]')).toBeVisible();
    await check('form');
    if (!isHindi) {
      await visitor.locator('input[name=name]').fill('Child Demo');
      await visitor.locator('input[name=guardianName]').fill('Parent Demo');
      await visitor.locator('input[name=guardianAgrees]').check();
      await visitor.getByRole('button', { name: 'Send' }).click();
      await expect(visitor.getByText('Thank you. We have your details.')).toBeVisible();
      await check('form sent');
    }
    await context.close();
  }

  await openAs(page, 'Billing', '/bills');
  await page.getByText('Add a bill', { exact: true }).click();
  await choosePatient(page, 'Child Demo');
  await page.getByLabel('What is it for?').fill('Consultation');
  await page.getByLabel('Amount in rupees').fill('452');
  await page.getByRole('button', { name: 'Add bill' }).click();
  const bill = page.getByRole('listitem').filter({ hasText: '₹452' });
  await bill.getByRole('button', { name: 'Send reminder' }).click();
  await expect(bill.getByText('1 reminder sent')).toBeVisible();
  await page.goto('/simulator');
  const payment = await linkOnPhone(page, /\/pay\//);
  for (const { name, viewport, colorScheme, isHindi } of SCREENS) {
    const context = await browser.newContext({ viewport, colorScheme, reducedMotion: 'reduce' });
    await context.addCookies([{ name: LANGUAGE_COOKIE, value: isHindi ? 'hi' : 'en', url: page.url() }]);
    const visitor = await context.newPage();
    await visitor.goto(payment);
    for (const what of ['payment', 'paid']) {
      if (what === 'paid' && !isHindi) {
        await visitor.getByRole('button', { name: 'Pay now' }).click();
        await expect(visitor.getByText('Paid. Thank you.')).toBeVisible();
      }
      for (const problem of await problemsOn(visitor)) found.push(`${what} (${name}) ${problem}`);
      await keepPicture(visitor, `${isHindi ? 'phone' : 'desktop'}-public-${what}`);
    }
    await context.close();
  }
  expect(found).toEqual([]);
});
