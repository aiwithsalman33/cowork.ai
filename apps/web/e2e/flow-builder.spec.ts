import { expect, test } from '@playwright/test';

/**
 * Flow builder walk-through (v3): template → change a button → publish → turn on →
 * simulator walks the whole path → turn off.
 *   npx playwright test e2e/flow-builder.spec.ts --project=smoke-laptop
 */
test('flow builder: template → edit button → publish → on → simulator → off @smoke @flows', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'smoke-laptop', 'the editor needs a wide screen');
  test.setTimeout(120_000);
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

  // create from the Welcome menu template
  await page.goto('/flows');
  await page.getByRole('button', { name: 'New flow' }).first().click();
  await page.getByRole('button', { name: /Welcome menu/ }).click();
  await page.getByRole('button', { name: 'Create flow' }).click();
  await page.waitForURL(/\/flows\/[a-z0-9]+$/);
  await expect(page.getByText('Ready to publish')).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/flow-editor-1280.png` });

  // change a button: select the buttons step and rename "New customer"
  await page.locator('.react-flow__node').filter({ hasText: 'Are you an existing customer' }).click();
  await page.getByLabel('Option 2 title').fill('First visit');
  await expect(page.locator('.react-flow__node').getByText('First visit')).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 10_000 });

  // publish and turn on
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText(/^Live v1$/)).toBeVisible();
  await page.getByRole('switch', { name: 'Flow on or off' }).click();
  await expect(page.getByText('Flow is on')).toBeVisible();

  // simulator: tap the renamed button and follow the path to the AI handoff
  await page.getByRole('button', { name: 'Test', exact: true }).click();
  const chat = page.getByRole('log', { name: 'Test chat messages' });
  await expect(chat.getByText('Are you an existing customer or new here?')).toBeVisible();
  await chat.getByRole('button', { name: 'First visit' }).click();
  await expect(chat.getByText('Tag added: new customer')).toBeVisible();
  await expect(chat.getByText('Your AI agent takes over from here')).toBeVisible();
  await page.getByRole('tab', { name: 'Telegram' }).click();
  await expect(chat.getByText('Are you an existing customer or new here?')).toBeVisible();
  if (process.env.SHOTS_DIR)
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/flow-editor-test-1280.png` });

  // turn off from the list
  await page.goto('/flows');
  await page.getByRole('switch', { name: /Turn .* on or off/ }).click();
  await expect(page.getByText('Flow is off')).toBeVisible();
});
