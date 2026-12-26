import { expect, openAs, openSimulator, test, viewAs, write } from './helpers';

test('a nurse answers a medical question that reception cannot read', async ({ page }) => {
  await openSimulator(page);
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

  // The simulator still shows the same patient, now with the answer.
  await page.goto('/simulator');
  await expect(page.getByRole('log')).toContainText('Please visit us today at 6 pm.');
});

test('an emergency reaches every page and is closed with a note', async ({ page }) => {
  await openSimulator(page);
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
  await expect(page.getByText('Family is taking him to the hospital.').first()).toBeVisible();
});

test('only a manager can approve a discount', async ({ page }) => {
  await openSimulator(page);
  await write(page, 'discount milega kya');
  await expect(page.getByText('Needs approval')).toBeVisible();

  // The command centre shows the work at once, and each role sees only its own part.
  await openAs(page, 'Manager', '/home');
  await expect(page.getByText('Held for staff approval').first()).toBeVisible();
  await expect(page.getByText('Simulator Patient')).toHaveCount(0);
  await expect(page.getByText('Median first reply')).toBeVisible();
  await viewAs(page, 'Receptionist');
  await expect(page.getByRole('link', { name: 'Simulator Patient' }).first()).toBeVisible();
  await expect(page.getByText('Median first reply')).toHaveCount(0);
  await page.getByRole('link', { name: /Drafts to approve/ }).click();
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

test('reception sees why a patient waits and finishes it without a message', async ({ page }) => {
  await openSimulator(page);
  await write(page, 'xyzzy plugh kuch aur');
  await expect(page.getByText('The patient is waiting for an answer from you.')).toBeVisible();

  await page.goto('/inbox?show=needs_staff');
  const row = page.getByRole('link', { name: /Simulator Patient/ }).first();
  await expect(row).toContainText('The patient is waiting for an answer from you.');
  await row.click();
  await expect(page.getByRole('heading', { name: 'For you to do' })).toBeVisible();
  await page.getByRole('button', { name: 'Done, no message needed' }).click();
  await expect(page.getByRole('heading', { name: 'For you to do' })).toHaveCount(0);
});

test('a visit is booked in Hinglish and the reminder arrives', async ({ page }) => {
  await openSimulator(page);
  await page.getByRole('button', { name: 'Book in Hinglish' }).click();
  await expect(page.getByRole('log')).toContainText('confirm hai', { timeout: 15_000 });
  await expect(page.getByRole('log')).toContainText('Reminder:', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Start guided demo' })).toBeVisible();
});
