import { test, expect } from '@playwright/test';

test('light and dark mode: switch, remembered, and applied before the page draws', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const dark = await background();
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  expect(await background()).not.toBe(dark);

  await page.request.post('/api/auth/register', { data: { name: 'Theme Tester', email: `theme-${Date.now()}@example.test`, password: 'browser-test-password' } });
  // The saved choice is applied by a startup script, before React renders.
  const seen: string[] = [];
  page.on('console', m => { if (m.text().startsWith('theme:')) seen.push(m.text()); });
  await page.addInitScript(() => document.addEventListener('readystatechange', () => { if (document.readyState === 'interactive') console.log(`theme:${document.documentElement.dataset.theme}`); }, { once: true }));
  await page.goto('/dashboard');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => seen[0]).toBe('theme:light');
  const card = page.locator('.card').first();
  expect(await card.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');

  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('interviewiq-theme'))).toBe('dark');
});
