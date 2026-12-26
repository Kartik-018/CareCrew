import { enterAs, expect, test } from './helpers';
import { keepPicture, problemsOn, SCREENS } from './screens';

/** Each page, opened by a role that may use it. A link pattern opens the first record in that list, or the one of a person. */
const PAGES: Readonly<Record<string, readonly (string | { in: string; link: RegExp; of?: string })[]>> = {
  // The chat of Diya Sample holds a long private link.
  Receptionist: ['/home', '/inbox', { in: '/inbox', link: /^\/inbox\/./ }, { in: '/inbox', link: /^\/inbox\/./, of: 'Diya Sample' }, '/approvals', '/emergencies', '/calendar', '/patients', { in: '/patients', link: /^\/patients\/./ }, '/reports', '/simulator', '/account', '/demo-inbox', '/no-such-page'],
  Nurse: ['/home', '/clinical', '/care', '/reports', { in: '/patients', link: /^\/patients\/./ }, { in: '/inbox', link: /^\/inbox\/./ }],
  Doctor: ['/home', '/clinical', '/care', '/calendar', '/patients'],
  Billing: ['/home', '/bills', '/patients'],
  Manager: ['/home', '/approvals', '/calendar', '/feedback', '/agents', '/agents/safety', '/agents/scheduler', '/knowledge', '/templates', '/settings', '/settings/doctors'],
  Admin: ['/home', '/settings/staff', '/settings/connections', '/settings/data', '/privacy', '/privacy/consent', '/privacy/log', '/privacy/breach', '/logs', '/logs/jobs', '/onboarding'],
};

for (const { name, viewport, colorScheme, isHindi } of SCREENS) {
  for (const [role, pages] of Object.entries(PAGES)) {
    test(`every page of the ${role} works for everyone: ${name}`, async ({ browser }) => {
      test.setTimeout(90_000);
      const context = await browser.newContext({ viewport, colorScheme, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const found: string[] = [];
      let where = '/sign-in';
      page.on('pageerror', (error) => found.push(`${where} fails: ${error.message}`));
      page.on('console', (message) => message.type() === 'error' && !where.startsWith('/no-such') && found.push(`${where} logs: ${message.text()}`));
      await enterAs(page, role);
      if (isHindi) {
        await page.getByRole('button', { name: 'हिन्दी' }).click();
        await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
      }
      for (const target of pages) {
        where = typeof target === 'string' ? target : `${target.in}/...`;
        await page.goto(typeof target === 'string' ? target : target.in);
        if (typeof target !== 'string') {
          const all = page.getByRole('main').getByRole('link');
          const links = await (target.of ? all.filter({ hasText: target.of }) : all).evaluateAll((found) => found.map((link) => link.getAttribute('href') ?? ''));
          const first = links.find((link) => target.link.test(link));
          if (first === undefined) {
            found.push(`${target.in} has no link to a record`);
            continue;
          }
          await page.goto(first);
        }
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        for (const problem of await problemsOn(page)) found.push(`${where} ${problem}`);
        // A page that the role may not open would pass every check above without being looked at.
        if (await page.getByText(isHindi ? 'आपकी भूमिका में' : 'Your role does not include this page.').count()) found.push(`${where} is closed to this role`);
        await keepPicture(page, `${isHindi ? 'phone' : 'desktop'}-${role}${where}`);
      }
      await context.close();
      expect(found).toEqual([]);
    });
  }
}
