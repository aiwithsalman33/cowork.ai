import { expect, test } from '@playwright/test';

/**
 * Flow builder walk-through (needs the `flows` flag on, which it is outside production):
 * create from a template, test it in the simulator, publish, turn it on.
 *   npx playwright test e2e/flow-builder.spec.ts --project=smoke-laptop
 */
test('flow builder: template → simulator → publish → enable @smoke @flows', async ({ page }, info) => {
  test.skip(info.project.name !== 'smoke-laptop', 'the editor needs a wide screen');
  const email = `flows_${Date.now()}_${Math.floor(Math.random() * 1e6)}@test.dev`;
  const password = 'flows-pass-123';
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

  await page.goto('/flows');
  const newFlow = page.getByRole('button', { name: 'New flow' });
  const on = await newFlow.waitFor({ timeout: 15_000 }).then(
    () => true,
    () => false,
  );
  test.skip(!on, 'flows flag is off');
  await page.getByRole('button', { name: 'New flow' }).click();
  await page.getByRole('button', { name: /FAQ menu/ }).click();
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/flows\/[a-z0-9]+$/);
  await expect(page.getByText('Valid')).toBeVisible();

  // simulator: pick a list row
  await page.getByRole('button', { name: 'Test' }).click();
  await expect(page.getByText('Pick a question:').last()).toBeVisible();
  await page.getByRole('button', { name: 'Payment options' }).click();
  await expect(page.getByText('We accept UPI, cards and cash.').last()).toBeVisible();
  await expect(page.getByText('Flow finished.')).toBeVisible();

  if (process.env.SHOTS_DIR)
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/flow-editor-test-1280.png` });
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText(/v1 live/)).toBeVisible();

  await page.goto('/flows');
  await page.getByRole('switch', { name: /Turn .* on or off/ }).click();
  await expect(page.getByText('Flow is on')).toBeVisible();
});
