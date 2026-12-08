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

test('signed-in pages keep the demo notice clear of the sidebar', async ({ page }) => {
  await page.route('**/api/deployment', route => route.fulfill({ json: { basicDemo: true } }));
  await page.request.post('/api/auth/register', { data: { name: 'Notice Tester', email: `notice-${Date.now()}@example.test`, password: 'browser-test-password' } });
  const notice = page.getByRole('complementary', { name: 'Demo limitations' });
  for (const width of [1440, 1000]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/dashboard');
    await expect(notice).toBeVisible();
    const sidebar = await page.locator('.sidebar').boundingBox();
    const box = await notice.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(sidebar!.x + sidebar!.width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.sidebar')).toBeHidden();
  expect((await notice.boundingBox())!.x).toBeLessThan(20);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('the demo notice says when hosted AI and voice answers are on', async ({ page }) => {
  await page.route('**/api/deployment', route => route.fulfill({ json: { basicDemo: true, ai: true, voice: true } }));
  await page.goto('/register');
  const notice = page.getByRole('complementary', { name: 'Demo limitations' });
  await expect(notice).toContainText("AI interviews and voice answers are on, within the free AI plan's daily limits.");
  await expect(notice).toContainText('Code execution and account email are off.');
  await expect(notice).not.toContainText('Hosted AI');
});
