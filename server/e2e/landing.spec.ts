import { test, expect } from '@playwright/test';

test('signed-out visitors get the landing page, which leads to sign-up and sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Walk In Prepared\.\s*Walk Out Confident\./);
  for (const id of ['features', 'how-it-works', 'privacy']) await expect(page.locator(`#${id}`)).toBeAttached();
  await page.getByRole('link', { name: 'Start practising' }).click();
  await expect(page).toHaveURL(/register$/);
  await page.getByRole('link', { name: 'InterviewIQ', exact: false }).first().click();
  await expect(page).toHaveURL(/127\.0\.0\.1:5101\/$/);
  await page.getByRole('link', { name: 'I have an account' }).click();
  await expect(page).toHaveURL(/login$/);
});

test('landing page fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Get started' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('signed-in visitors go straight to the dashboard', async ({ page }) => {
  await page.request.post('/api/auth/register', { data: { name: 'Landing Tester', email: `landing-${Date.now()}@example.test`, password: 'browser-test-password' } });
  await page.goto('/');
  await expect(page).toHaveURL(/dashboard$/);
});
