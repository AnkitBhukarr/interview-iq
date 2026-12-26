import { test, expect, type Page } from '@playwright/test';

async function register(page: Page, name: string) {
  await page.request.post('/api/auth/register', { data: { name, email: `${name.toLowerCase().replace(/ /g, '-')}-${Date.now()}@example.test`, password: 'browser-test-password' } });
}
async function add(page: Page, site: string, handle: string) {
  const row = page.getByRole('dialog').getByRole('group', { name: site, exact: true });
  const another = row.getByRole('button', { name: `Add another ${site} account` });
  if (await another.isVisible()) await another.click();
  await row.getByRole('textbox', { name: `${site} username` }).fill(handle);
  await row.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(row.getByText(handle.replace(/^.*\/(?=[^/]+\/?$)/, '').replace(/\/$/, ''), { exact: true })).toBeVisible();
}

test('a learner adds accounts on many coding sites and sees them together', async ({ page }) => {
  await register(page, 'Profile Linker');
  await page.goto('/dashboard');
  const card = page.getByRole('region', { name: 'Coding profiles' });
  await expect(card).toContainText('Track your coding profiles here');
  await card.getByRole('link', { name: /Add platforms/ }).click();
  await expect(page).toHaveURL(/\/profiles$/);
  // Coding profiles has its own place in the workspace menu.
  await expect(page.getByRole('link', { name: 'Coding profiles' }).first()).toHaveAttribute('aria-current', 'page');

  // Every site is offered, grouped by kind, each with its profile address.
  const github = page.getByRole('group', { name: 'GitHub', exact: true });
  await expect(github).toContainText('https://github.com/');
  await expect(page.getByRole('group', { name: 'Kaggle' })).toContainText('Link only');
  for (const site of ['LeetCode', 'Code360', 'GeeksforGeeks', 'InterviewBit', 'CodeChef', 'Codeforces', 'HackerRank', 'HackerEarth', 'AtCoder', 'TensorTonic'])
    await expect(page.getByRole('group', { name: site, exact: true })).toBeVisible();
  await github.getByRole('textbox', { name: 'GitHub username' }).fill('https://gitlab.com/asha');
  await github.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(github.getByRole('alert')).toHaveText('That is not a valid GitHub username or profile link.');

  // The first account opens the dashboard, with the list in a dialog to keep adding.
  await github.getByRole('textbox', { name: 'GitHub username' }).fill('@asha-dev');
  await github.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Manage platforms' })).toBeVisible();
  await add(page, 'LeetCode', 'https://leetcode.com/u/asha_codes/');
  await add(page, 'Codeforces', 'asha.cf');
  await add(page, 'CodeChef', 'asha_chef');
  await add(page, 'AtCoder', 'asha_ac');
  await add(page, 'GeeksforGeeks', 'asha_gfg');
  await add(page, 'HackerRank', 'asha_hr');
  await add(page, 'Kaggle', 'asha_ml');
  await add(page, 'Code360', 'https://www.naukri.com/code360/profile/5e1f0c2a-77b4-4c1d-9a0e-3f6b2d8c9e14');
  // A second account on the same site; this one does not exist.
  await add(page, 'LeetCode', 'nobody_here');
  await expect(page.getByRole('dialog').getByRole('group', { name: 'LeetCode', exact: true }).getByRole('img', { name: 'LeetCode has no account with this name' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const accounts = page.getByRole('region', { name: 'Your accounts' });
  for (const text of ['Problem solving', 'Development', 'Machine learning', 'asha_codes', 'nobody_here', 'asha.cf', 'asha_ml']) await expect(accounts).toContainText(text);
  await expect(accounts.getByRole('link', { name: 'Open LeetCode profile asha_codes' })).toHaveAttribute('href', 'https://leetcode.com/u/asha_codes/');
  await expect(accounts).toContainText('A username was not found');
  await expect(accounts).toContainText('5e1f0c2a-77b4-4c1d-9a0e-3f6b2d8c9e14');
  // 212 LeetCode + 5 Codeforces + 64 CodeChef + 38 AtCoder + 143 GeeksforGeeks + 66 HackerRank + 42 Code360 (30 coding, 12 MCQ)
  await expect(page.locator('.cp-metrics')).toContainText('Questions solved570');

  // One calendar for every site, or one site at a time.
  const activity = page.getByRole('region', { name: 'Activity in the last year' });
  await expect(activity).toContainText(/From GitHub \([\d,]+ contributions, not submissions\), LeetCode, Codeforces, CodeChef, AtCoder, GeeksforGeeks, HackerRank, Code360/);
  // GitHub contributions colour the squares but are not in the number of submissions.
  await expect(activity).toContainText(/Submissions in the last year [\d,]+/);
  await expect(page.locator('.cp-metrics')).toContainText(/Total submissions[\d,]+All time: .*LeetCode\s1,431.*AtCoder\s90.*Code360\s42.*CodeChef\snot included/);
  expect(await activity.locator('.hm.l1, .hm.l2, .hm.l3, .hm.l4').count()).toBeGreaterThan(150);
  expect(await activity.locator('.hm-month').count()).toBe(12);
  expect(await page.locator('.heatmap-scroll').evaluate(el => el.scrollLeft + el.clientWidth >= el.scrollWidth - 1)).toBe(true);
  const all = await activity.locator('.heatmap-facts').innerText();
  await activity.getByRole('combobox', { name: 'Show activity from' }).selectOption({ label: 'GitHub' });
  await expect(activity).toContainText('Contributions in the last year');
  await expect(activity).toContainText('From GitHub');
  expect(await activity.locator('.heatmap-facts').innerText()).not.toBe(all);

  const rating = page.getByRole('region', { name: 'Contest rating', exact: true });
  await rating.getByRole('button', { name: 'AtCoder' }).click();
  await expect(rating).toContainText('AtCoder Beginner Contest 404');
  await expect(rating.getByRole('img')).toHaveAttribute('aria-label', /AtCoder rating over 5 contests/);
  const ratings = page.getByRole('region', { name: 'Contest ratings', exact: true });
  await expect(ratings).toContainText('1,688');
  await expect(ratings).toContainText('CodeChef');
  // One DSA chart for LeetCode, GeeksforGeeks, Code360 (MCQs as Basic) and HackerRank, which gives no difficulty.
  const distribution = page.getByRole('region', { name: 'Question distribution' });
  await expect(distribution).toContainText('LeetCode 212 · GeeksforGeeks 143 · Code360 42 · HackerRank 66');
  await expect(distribution).toContainText('Basic25');
  await expect(distribution).toContainText('No level66');
  await expect(distribution).not.toContainText('Practice sites');
  await expect(distribution).toContainText('Medium157');
  // Only what no other card shows: no totals or usernames again, and nothing for sites without extra figures.
  const extras = page.getByRole('region', { name: 'More from each site' });
  await expect(extras).toContainText('30 coding, 12 MCQ');
  await expect(extras).not.toContainText('submissions');
  await expect(extras).not.toContainText('asha_codes');
  await expect(extras).not.toContainText('Codeforces');
  await expect(page.getByRole('region', { name: 'Topic analysis' })).toContainText('Arrays');
  await expect(page.getByRole('region', { name: 'Badges and awards' })).toContainText('100 Days Badge 2026');

  // Removing the missing account.
  await page.getByRole('button', { name: 'Manage platforms' }).click();
  await page.getByRole('button', { name: 'Remove LeetCode account nobody_here' }).click();
  await expect(page.getByRole('dialog')).not.toContainText('nobody_here');
  await page.keyboard.press('Escape');
  await expect(accounts).not.toContainText('A username was not found');

  // There is no refresh button: opening the page with old numbers reads every site again. A reply that is lost comes back
  // as "too soon" (429) when the browser asks twice; the new numbers appear all the same.
  await expect(page.getByRole('button', { name: 'Refresh' })).toHaveCount(0);
  for (const status of [200, 429]) {
    await page.route('**/api/coding-profiles', async route => {
      const response = await route.fetch(), body = await response.json();
      body.stale = true; body.nextRefreshAt = null; body.summary.problemsSolved = 1;
      await route.fulfill({ response, json: body });
    }, { times: 1 });
    const refreshed = page.waitForResponse(r => r.url().endsWith('/api/coding-profiles/refresh') && r.status() === status, { timeout: 25_000 });
    await page.goto('/profiles');
    await refreshed;
    await expect(page.locator('.cp-metrics')).toContainText('Questions solved570');
    await expect(accounts).toContainText('Updated just now');
  }

  await page.goto('/dashboard');
  await expect(page.getByRole('region', { name: 'Coding profiles' })).toContainText('570 problems solved');

  for (const width of [1440, 1366, 1100, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/profiles');
    await expect(page.locator('.cp-layout')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // Each account row, its status and its link stay inside the card, however long the name.
    expect(await page.locator('.cp-accounts li').evaluateAll(rows => rows.filter(li => {
      const row = li.getBoundingClientRect(), card = li.closest('.cp-accounts')!.getBoundingClientRect();
      return row.right > card.right + 0.5 || [...li.children].some(c => c.getBoundingClientRect().right > row.right + 0.5);
    }).map(li => li.textContent))).toEqual([]);
    // However far down the page is scrolled, the accounts panel (it stays in view on wide screens) never covers another card.
    expect(await page.evaluate(async () => {
      const panel = document.querySelector('.cp-accounts')!, covered = new Set<string>();
      for (let y = 0; y <= document.documentElement.scrollHeight; y += 200) {
        window.scrollTo(0, y); await new Promise(r => requestAnimationFrame(r));
        const a = panel.getBoundingClientRect();
        for (const card of document.querySelectorAll('.cp-main .card, .cp-right .card')) {
          const b = card.getBoundingClientRect();
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) covered.add(card.getAttribute('aria-label') ?? card.className);
        }
      }
      window.scrollTo(0, 0);
      return [...covered];
    })).toEqual([]);
    // Wide screens show all twelve months of activity without scrolling.
    if (width > 390) expect(await page.locator('.heatmap-scroll').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }

  // The logo opens the overview (there is no Overview menu item) and the round initial opens the account page.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('link', { name: 'Overview', exact: true })).toHaveCount(0);
  await expect(page.getByText('Portfolio MVP')).toHaveCount(0);
  await page.getByRole('link', { name: 'Your account' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await page.locator('.sidebar .brand').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/profiles');
  await page.locator('.mobile-brand').click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
