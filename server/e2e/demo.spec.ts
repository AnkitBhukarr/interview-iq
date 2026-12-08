import { test, expect } from '@playwright/test';

test('free demo explains its separate accounts and unavailable hosted features on mobile', async ({ page }) => {
  await page.route('**/api/deployment', route => route.fulfill({ json: { basicDemo: true } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/register');
  const notice = page.getByRole('complementary', { name: 'Demo limitations' });
  await expect(notice).toContainText('existing Google Cloud accounts have not been migrated');
  await expect(notice).toContainText('code execution and account email are off');
  await expect(page.locator('input[type=email]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
