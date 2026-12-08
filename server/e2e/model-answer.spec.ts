import { test, expect, type Page } from '@playwright/test';

async function register(page: Page, name: string) {
  await page.request.post('/api/auth/register', { data: { name, email: `${name.toLowerCase().replace(/ /g, '-')}-${Date.now()}@example.test`, password: 'browser-test-password' } });
}

test('after each answer in an AI interview, the correct answer to that question appears above the next one', async ({ page }) => {
  await register(page, 'Model Answer Reader');
  expect((await page.request.post('/__test/enable-gateway')).status()).toBe(204);
  try {
    const consent = await (await page.request.get('/api/account/ai-consent')).json();
    expect((await page.request.post('/api/account/ai-consent', { data: { version: consent.disclosure.version, accepted: true } })).status()).toBe(200);
    await page.goto('/interview/new');
    await expect(page.getByLabel('Use AI for this interview')).toBeChecked();
    await page.getByRole('button', { name: /Start interview/ }).click();
    await expect(page.locator('.question-card h2')).toHaveText('Explain indexed access, question 1.');
    await expect(page.locator('.model-answer')).toHaveCount(0);
    await page.locator('.answer-card textarea').fill('Arrays allow indexed access; linked lists need traversal.');
    await page.getByRole('button', { name: /Submit & continue/ }).click();
    await expect(page.locator('.question-card h2')).toHaveText('Explain indexed access, question 2.');
    const shown = page.locator('details.model-answer');
    await expect(shown.locator('summary')).toHaveText('Correct answer · Question 1');
    await expect(shown).toHaveAttribute('open', '');
    await expect(shown).toContainText('a read is O(1)');
    await expect(shown).toContainText('double-check important facts');
    // It folds away, and the answered-questions list keeps it next to the candidate's own answer.
    await shown.locator('summary').click();
    await expect(shown).not.toHaveAttribute('open', '');
    await page.locator('.prior-card summary').first().click();
    await expect(page.locator('.prior-model-answer')).toContainText('Correct answer: Arrays keep elements next to each other');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await page.request.post('/__test/disable-ai');
  }
});

test('the results page shows the correct answer under each reviewed question', async ({ page }) => {
  await register(page, 'Model Answer Results');
  const { id } = await (await page.request.post('/__test/seed-evidence')).json();
  await page.goto(`/interview/${id}/results`);
  const first = page.locator('.evidence-review').first();
  await expect(first.locator('details.model-answer summary')).toHaveText('Correct answer · Question 1');
  await expect(first.locator('details.model-answer')).toContainText('Arrays give O(1) indexed reads because each address is computed from the index.');
  // The second question has no stored model answer, so nothing is shown for it.
  await expect(page.locator('.evidence-review').nth(1).locator('details.model-answer')).toHaveCount(0);
});
