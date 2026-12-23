import { test, expect, type Page } from '@playwright/test';

async function register(page: Page, name: string) {
  await page.request.post('/api/auth/register', { data: { name, email: `${name.toLowerCase().replace(/ /g, '-')}-${Date.now()}@example.test`, password: 'browser-test-password' } });
}

test('a learner links LeetCode, Codeforces and GitHub and sees their progress in one place', async ({ page }) => {
  await register(page, 'Profile Linker');
  await page.goto('/dashboard');
  const card = page.getByRole('region', { name: 'Coding profiles' });
  await expect(card).toContainText('Track LeetCode, Codeforces and GitHub here');
  await card.getByRole('link', { name: /Add usernames/ }).click();
  await expect(page).toHaveURL(/\/profiles$/);
  await expect(page.getByRole('navigation', { name: 'Practice labs' }).getByRole('link', { name: 'Profiles' })).toHaveAttribute('aria-current', 'page');

  await page.getByRole('textbox', { name: 'GitHub' }).fill('https://gitlab.com/asha');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('That is not a valid GitHub username or profile link.');

  await page.getByRole('textbox', { name: 'LeetCode' }).fill('https://leetcode.com/u/asha_codes/');
  await page.getByRole('textbox', { name: 'Codeforces' }).fill('asha.cf');
  await page.getByRole('textbox', { name: 'GitHub' }).fill('@asha-dev');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.profile-metrics')).toContainText('217'); // 212 on LeetCode + 5 on Codeforces
  await expect(page.locator('.profile-metrics')).toContainText('LeetCode + Codeforces');
  const leetcode = page.getByRole('region', { name: 'LeetCode', exact: true });
  await expect(leetcode).toContainText('212problems solved');
  await expect(leetcode).toContainText('1,688');
  await expect(leetcode.getByRole('link', { name: /asha_codes/ })).toHaveAttribute('href', 'https://leetcode.com/u/asha_codes/');
  const codeforces = page.getByRole('region', { name: 'Codeforces', exact: true });
  await expect(codeforces).toContainText('1,532');
  await expect(codeforces).toContainText('Specialist');
  await expect(codeforces).toContainText('greedy · 2');
  const github = page.getByRole('region', { name: 'GitHub', exact: true });
  await expect(github).toContainText('14public repositories');
  await expect(github).toContainText('TypeScript · 2');
  await expect(page.getByRole('region', { name: 'Submissions in the last year' })).toBeVisible();
  expect(await page.locator('.heatmap-grid .hm.l1, .heatmap-grid .hm.l2, .heatmap-grid .hm.l3, .heatmap-grid .hm.l4').count()).toBeGreaterThan(50);
  // The newest weeks are in view without scrolling.
  expect(await page.locator('.heatmap-scroll').evaluate(el => el.scrollLeft + el.clientWidth >= el.scrollWidth - 1)).toBe(true);

  // A refresh straight away is turned down politely.
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('status')).toContainText('refreshed a few minutes ago');

  // A wrong username is reported on its card.
  await page.getByRole('button', { name: /Edit usernames/ }).click();
  await page.getByRole('textbox', { name: 'Codeforces' }).fill('nobody_here');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(codeforces).toContainText('Not found');
  await expect(codeforces).toContainText('Codeforces has no account named “nobody_here”');
  await expect(page.locator('.profile-metrics')).toContainText('212');

  await page.goto('/dashboard');
  await expect(page.getByRole('region', { name: 'Coding profiles' })).toContainText('212 problems solved');
  await expect(page.getByRole('region', { name: 'Coding profiles' })).toContainText('LeetCode rating 1688');

  for (const width of [1000, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/profiles');
    await expect(page.locator('.profile-grid')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
