import { test, type Page } from '@playwright/test';

/**
 * v3 before/after screenshots of every page, signed in as the seeded demo tenant
 * (npm run seed:demo -w @cowork/api). Not part of CI:
 *   V3_SHOTS=../../docs/screenshots/v3/before npx playwright test e2e/v3-shots.spec.ts \
 *     --project=smoke-phone --project=smoke-laptop
 * Admin pages need ADMIN_EMAIL / ADMIN_PASSWORD.
 */
const dir = process.env.V3_SHOTS;
const PUBLIC = ['/', '/login', '/signup', '/pricing'];
const APP = [
  '/dashboard',
  '/conversations',
  '/flows',
  '/agent',
  '/knowledge',
  '/leads',
  '/appointments',
  '/learning',
  '/integrations',
  '/billing',
  '/logs',
  '/docs',
];
const ADMIN = ['/admin', '/admin/users', '/admin/plans', '/admin/flags'];

const file = (p: string) => p.replace(/^\//, '').replace(/\//g, '-') || 'landing';

async function shoot(page: Page, paths: string[], size: string) {
  for (const p of paths) {
    const res = await page.goto(p);
    if (res && res.status() === 404) continue;
    await page.waitForLoadState('networkidle').catch(() => null);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${dir}/${file(p)}-${size}.png`, fullPage: true });
  }
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL(/\/(dashboard|admin)/, { timeout: 30_000 });
}

test('v3 page screenshots @smoke @v3shots', async ({ page, context }, info) => {
  test.skip(!dir, 'set V3_SHOTS');
  test.setTimeout(240_000);
  const size = info.project.name === 'smoke-phone' ? '375' : '1280';
  await shoot(page, PUBLIC, size);
  await signIn(page, 'demo@cowork.test', 'demo-pass-123');
  await shoot(page, APP, size);
  // the flow editor of the first demo flow
  await page.goto('/flows');
  const link = page.locator('a[href^="/flows/"]').first();
  await link.waitFor({ timeout: 10_000 }).catch(() => null);
  const href = (await link.count()) ? await link.getAttribute('href') : null;
  if (href) {
    await page.goto(href);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${dir}/flow-editor-${size}.png`, fullPage: false });
  }
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    await context.clearCookies();
    await signIn(page, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
    await shoot(page, ADMIN, size);
  }
});
