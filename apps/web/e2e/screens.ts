import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const SCREENS = [
  { name: 'phone, Hindi, dark', viewport: { width: 360, height: 740 }, colorScheme: 'dark', isHindi: true },
  { name: 'desktop, English, light', viewport: { width: 1366, height: 768 }, colorScheme: 'light', isHindi: false },
] as const;
/** Set this to a folder to keep a picture of every page. */
const pictures = process.env['E2E_PICTURES'];

/** What is wrong with the page that is open now: too wide, no heading, or a problem for people who use assistive tools. */
export async function problemsOn(page: Page): Promise<string[]> {
  const problems: string[] = [];
  // After a change, Next.js takes the title away for a moment and puts it back.
  await expect(page).toHaveTitle(/\S/);
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (extra > 0) problems.push(`is ${extra} px wider than the screen`);
  const headings = await page.getByRole('heading', { level: 1 }).count();
  if (headings !== 1) problems.push(`has ${headings} main headings`);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  for (const { id, nodes } of violations) problems.push(`${id}: ${nodes.slice(0, 3).map((node) => node.html.slice(0, 160)).join(' | ')}`);
  return problems;
}

export async function keepPicture(page: Page, name: string): Promise<void> {
  if (!pictures) return;
  mkdirSync(pictures, { recursive: true });
  await page.screenshot({ path: join(pictures, `${name.replaceAll('/', '_')}.png`), fullPage: true });
}
