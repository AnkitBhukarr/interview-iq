import { test, expect, type Locator, type Page } from '@playwright/test';

// The signed-in pages keep to one small set of sizes, colours, corners and buttons (the scale at the top of style.css).
const look = (page: Page) => page.evaluate(() => {
  const sizes = new Set<string>(), colours = new Set<string>(), corners = new Set<string>(), buttons = new Set<string>(), plain: string[] = [], small: string[] = [], cut: string[] = [], skipped: string[] = [];
  let level = 0;
  for (const el of document.querySelectorAll('body *')) {
    const box = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!box.width || !box.height || s.visibility === 'hidden') continue;
    if (s.borderTopLeftRadius !== '0px') corners.add(s.borderTopLeftRadius);
    if (el.matches('button, a.button')) buttons.add([s.backgroundColor, s.backgroundImage, s.color, s.borderTopLeftRadius, s.fontSize].join());
    // A .button without a variant falls back to the browser's grey.
    if (el.matches('.button') && !el.matches('.primary, .secondary, .light, .outline-white, .danger, .quiet')) plain.push(el.textContent!);
    if (/^H[1-6]$/.test(el.tagName)) { const n = Number(el.tagName[1]); if (n > level + 1) skipped.push(el.textContent!); level = n; }
    if (el.tagName === 'OPTION' || ![...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())) continue;
    sizes.add(s.fontSize); colours.add(el instanceof SVGElement ? s.fill : s.color);
    // The line under the logo is part of the logo.
    if (parseFloat(s.fontSize) < 12 && !el.closest('.wordmark')) small.push(el.textContent!);
    if (s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth && !el.hasAttribute('title')) cut.push(el.textContent!);
  }
  return { sizes: sizes.size, colours: colours.size, corners: corners.size, buttons: buttons.size, plain, small, cut, skipped, sideways: document.documentElement.scrollWidth > innerWidth };
});

const check = async (page: Page) => {
  for (const [width, height] of [[1440, 1000], [1366, 768], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const seen = await look(page);
    expect(seen, `${page.url()} at ${width}px`).toMatchObject({ plain: [], small: [], cut: [], skipped: [], sideways: false });
    expect(seen.sizes).toBeLessThanOrEqual(10); expect(seen.colours).toBeLessThanOrEqual(12); expect(seen.corners).toBeLessThanOrEqual(6);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
};
const box = async (at: Locator) => { const b = (await at.boundingBox())!, r = (n: number) => Math.round(n * 10) / 10; return { x: r(b.x), y: r(b.y), width: r(b.width), height: r(b.height) }; };

// Pages fade in and move a few pixels while they do.
const still = (page: Page) => page.locator('.page-enter').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)).then(() => {}));

test.beforeEach(async ({ page }) => {
  await page.request.post('/api/auth/register', { data: { name: 'Usability Candidate', email: `usability-candidate-${Date.now()}@example.test`, password: 'browser-test-password' } });
  expect((await page.request.post('/__test/enable-gateway')).status()).toBe(204);
});
test.afterEach(async ({ page }) => { await page.request.post('/__test/disable-ai'); });
async function allowAI(page: Page) {
  const consent = await (await page.request.get('/api/account/ai-consent')).json();
  await page.request.post('/api/account/ai-consent', { data: { version: consent.disclosure.version, accepted: true } });
}

test('the dashboard and Coding profiles stay readable and consistent', async ({ page }) => {
  await allowAI(page);
  await page.request.post('/__test/seed-evidence');
  for (const [platform, handle] of [['leetcode', 'asha_codes'], ['codeforces', 'asha.cf'], ['code360', '5e1f0c2a-77b4-4c1d-9a0e-3f6b2d8c9e14'], ['gfg', 'asha_gfg'], ['github', 'asha-dev']])
    expect((await page.request.post('/api/coding-profiles/accounts', { data: { platform, handle } })).status()).toBe(201);

  await page.goto('/dashboard');
  await expect(page.getByRole('region', { name: "Today's practice" })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Coding profiles' })).toBeVisible();
  await expect(page.locator('.history-row')).toHaveCount(1);
  await check(page);
  // One main button; the sidebar shows where you are; the status sits near the interview's name.
  await expect(page.locator('.button.primary, .button.light')).toHaveText(['Start practicing']);
  await expect(page.locator('.sidebar').getByRole('link', { name: 'InterviewIQ overview' })).toHaveAttribute('aria-current', 'page');
  const name = (await page.locator('.history-details').boundingBox())!, status = (await page.locator('.history-row .status-chip').boundingBox())!;
  expect(status.x - (name.x + name.width)).toBeLessThan(24);

  await page.goto('/profiles');
  await expect(page.locator('.cp-accounts li')).toHaveCount(5);
  await check(page);
  await expect(page.locator('.sidebar [aria-current]')).toHaveText('Coding profiles');
  const middle = async (selector: string) => { const b = (await page.locator(selector).first().boundingBox())!; return b.y + b.height / 2; };
  expect(Math.abs(await middle('.page-heading h1') - await middle('.profile-actions .button'))).toBeLessThan(1);
  for (const link of await page.locator('.cp-accounts a').all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(32);
  const manage = (await page.getByRole('button', { name: 'Manage platforms' }).boundingBox())!, add = (await page.getByRole('button', { name: 'Add platform' }).boundingBox())!;
  expect(add.height).toBe(manage.height);
  // Starting a session is a button in the sidebar, on short screens too.
  for (const height of [1000, 768]) {
    await page.setViewportSize({ width: 1366, height });
    await expect(page.locator('.sidebar .button', { hasText: 'Start a session' })).toBeInViewport({ ratio: 1 });
  }
});

test('Learn shows a few skills per type, each with its button beside the name', async ({ page }) => {
  await allowAI(page); await page.request.post('/__test/seed-evidence');
  await page.goto('/learn');
  const technical = page.getByRole('region', { name: 'Technical skills' });
  await expect(technical.locator('.skill-row')).toHaveCount(6);
  await check(page);
  expect((await look(page)).buttons).toBeLessThanOrEqual(5);
  await expect(page.locator('.button.primary')).toHaveText(["Start today's drill"]);
  for (const row of await page.locator('.skill-row').all()) {
    const name = await box(row.locator('.skill-name')), button = await box(row.getByRole('button', { name: /^Practise ./ })), cell = await box(row);
    expect(Math.abs(name.y + name.height / 2 - button.y - button.height / 2)).toBeLessThan(2);
    expect(Math.abs(cell.x + cell.width - button.x - button.width)).toBeLessThan(10);
  }
  await technical.getByRole('button', { name: 'Show 3 more Technical skills' }).click();
  await expect(technical.locator('.skill-row')).toHaveCount(9);
});

test('the labs put the title first and line the filters up with the cards', async ({ page }) => {
  for (const path of ['/coding', '/design']) {
    await page.goto(path);
    await expect(page.locator('.problem-card').first()).toBeVisible();
    await check(page);
    expect((await box(page.locator('h1'))).y).toBeLessThan((await box(page.locator('.lab-tabs'))).y);
    await expect(page.locator('.sidebar [aria-current]')).toHaveText('Labs');
  }
  await page.goto('/coding'); await expect(page.locator('.problem-card').first()).toBeVisible(); await still(page);
  const card = (n: number) => box(page.locator('.problem-card').nth(n)), kinds = await box(page.locator('.kind-select')), level = await box(page.getByLabel('Difficulty'));
  expect(Math.abs(kinds.x + kinds.width - (await card(1)).x - (await card(1)).width)).toBeLessThan(2);
  expect(Math.abs(level.x - (await card(2)).x)).toBeLessThan(1); expect(Math.abs(level.y - kinds.y)).toBeLessThan(1);
  // A wide screen has no large empty strip beside the sidebar.
  await page.setViewportSize({ width: 1920, height: 1000 });
  expect((await box(page.locator('h1'))).x - 256).toBeLessThan(110);
});

test('New interview keeps Start in reach and the AI permission short', async ({ page }) => {
  await page.goto('/interview/new');
  await expect(page.getByRole('checkbox', { name: /^I agree to send my interview content/ })).toBeVisible();
  // Before agreeing: who gets what, and what is kept, is visible; the rest opens on demand.
  for (const text of [/^Your role, topic, interview questions/, /^Provider processing and retention follow/]) await expect(page.getByText(text)).toBeVisible();
  await expect(page.getByText(/^Question model:/)).toBeHidden();
  await page.getByText(/^Read the full details/).click();
  await expect(page.getByText(/^Question model:/)).toBeVisible();
  await expect(page.locator('.ai-details dt')).toContainText(['AI models', 'Resume and job descriptions', 'Changing your mind']);
  await allowAI(page); await page.reload();
  await expect(page.locator('.num-pill')).toHaveText(['01', '02', '03', '04', '05', '06', '07', '08', '09']);
  await check(page);
  expect((await look(page)).buttons).toBeLessThanOrEqual(5);
  const start = page.getByRole('button', { name: 'Start interview' });
  for (const [width, height] of [[1440, 1000], [1366, 768], [390, 844]]) {
    await page.setViewportSize({ width, height }); await page.evaluate(() => scrollTo(0, 0));
    await expect(start).toBeInViewport({ ratio: 1 });
    await start.click({ trial: true }); // nothing covers it, such as the phone menu
  }
  // Every choice is marked the same way.
  const marks = await page.locator('.setup-form [aria-pressed=true]').evaluateAll(all => all.map(b => { const s = getComputedStyle(b); return [s.backgroundImage, s.boxShadow, s.color, s.borderRadius, getComputedStyle(b, '::after').width].join(); }));
  expect(marks).toHaveLength(6); expect(new Set(marks).size).toBe(1);
});

test('Resume & code, Campus and Account use one form layout', async ({ page }) => {
  await page.goto('/documents');
  await expect(page.locator('.account-card.is-empty')).toHaveCount(2);
  await check(page);
  const title = await box(page.getByLabel('Title')), project = await box(page.getByLabel('Project name'));
  expect(project.width).toBe(title.width);
  const save = await box(page.getByRole('button', { name: 'Save resume' })), upload = await box(page.getByRole('button', { name: 'Upload project' }));
  expect([upload.x, upload.width, upload.height]).toEqual([save.x, save.width, save.height]);

  await page.goto('/campus');
  const join = page.getByRole('button', { name: 'Join', exact: true }), create = page.getByRole('button', { name: 'Create', exact: true });
  await expect(join).toBeVisible(); await check(page);
  const a = await box(join), b = await box(create), field = await box(page.getByLabel('Organisation name'));
  expect([a.x, a.width, a.height]).toEqual([b.x, b.width, b.height]); expect(Math.abs(b.height - field.height)).toBeLessThan(2);
  // The agreement stands outside the note, and the button says what it is waiting for.
  await expect(page.locator('.sharing-terms input')).toHaveCount(0);
  await expect(join).toHaveAccessibleDescription(/Enter the code/);
  await page.getByLabel('Join code').fill('K7Q2M9XD'); await expect(join).toHaveAccessibleDescription(/Tick the box/);
  await page.getByLabel('I agree to share this').check(); await expect(join).toBeEnabled();

  await page.goto('/account');
  await expect(page.getByRole('button', { name: 'Revoke session: this session' })).toHaveText('Revoke session');
  await check(page);
  await expect(page.locator('.button.primary')).toHaveCount(0);
  await expect(page.locator('.button.danger')).toHaveText(['Permanently delete account']);
  const card = await box(page.locator('.account-card').first()), last = await box(page.getByLabel('New password'));
  expect(card.x + card.width - last.x - last.width).toBeLessThan(30);
});

test('My interviews shows the status and score beside the name', async ({ page }) => {
  const row = (_id: string, feedback?: object) => ({ _id, role: 'Software Development Engineer', type: 'Technical', topic: 'DSA', difficulty: 'Intermediate', status: 'completed', createdAt: '2026-12-08T09:00:00Z', feedback });
  await page.route('**/api/interviews', route => route.fulfill({ json: { interviews: [row('a'.repeat(24), { score: 62 }), row('b'.repeat(24))], nextCursor: null } }));
  await page.goto('/history');
  const rows = page.locator('.history-row');
  await expect(rows).toHaveCount(2);
  await check(page);
  await expect(rows.nth(0)).toContainText('62/100'); await expect(rows.nth(1)).toContainText('Not scored');
  for (const item of await rows.all()) {
    const name = await box(item.locator('.history-details')), status = await box(item.locator('.status-chip')), score = await box(item.locator('.mini-score'));
    expect(status.x - name.x - name.width).toBeLessThan(24); expect(score.x - status.x - status.width).toBeLessThan(24);
  }
});
