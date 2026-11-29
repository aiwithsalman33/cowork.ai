import { test } from '@playwright/test';

/**
 * Screenshots for PR descriptions. Not part of CI:
 *   SHOTS_DIR=../../docs/screenshots/phase-N SHOTS_PAGES=/dashboard,/billing \
 *     npx playwright test e2e/screenshots.spec.ts --project=smoke-phone --project=smoke-laptop --grep @shots
 */
const dir = process.env.SHOTS_DIR ?? 'shots';
const pages = (process.env.SHOTS_PAGES ?? '/dashboard').split(',');
const publicPages = (process.env.SHOTS_PUBLIC ?? '/login').split(',').filter(Boolean);

test('page screenshots @smoke @shots', async ({ page }, info) => {
  test.skip(!process.env.SHOTS_DIR, 'set SHOTS_DIR to take screenshots');
  const size = info.project.name === 'smoke-phone' ? '375' : '1280';
  const name = (p: string) => p.replace(/^\//, '').replace(/\//g, '-') || 'home';

  for (const p of publicPages) {
    await page.goto(p);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${dir}/${name(p)}-${size}.png`, fullPage: true });
  }

  const email = `shots_${Date.now()}_${Math.floor(Math.random() * 1e6)}@test.dev`;
  const password = 'shots-pass-123';
  await page.goto('/signup');
  await page.getByLabel('Your name').fill('Asha Rao');
  await page.getByLabel('Business name').fill('Green Leaf Bakery');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/login/, { timeout: 30_000 });
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });

  // "/knowledge#Documents" opens the page and clicks the "Documents" tab
  for (const entry of pages) {
    const [p, tab] = entry.split('#') as [string, string | undefined];
    await page.goto(p);
    await page.waitForLoadState('networkidle');
    if (tab) await page.getByRole('tab', { name: tab }).click();
    await page.waitForTimeout(700);
    await page.screenshot({
      path: `${dir}/${name(p)}${tab ? `-${tab.toLowerCase()}` : ''}-${size}.png`,
      fullPage: true,
    });
  }
});
