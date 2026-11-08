// Local browser emulation with synthetic API data; never contacts a live API.
const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const output = path.join(os.tmpdir(), 'mixfood-about-feedback-qa');
fs.mkdirSync(output, { recursive: true });
const feedback = [{ id: 1, category: 'FOOD', status: 'NEW', message: 'Long feedback '.repeat(160), context: 'Pad Thai '.repeat(20), name: 'Guest '.repeat(18), contact: 'guest@example.invalid', internalNote: '', createdAt: '2026-11-08T10:00:00Z', updatedAt: '2026-11-08T10:00:00Z' }];
let failSubmission = false;
let listMode = 'normal';
let writes = 0;
async function mocks(context) {
  await context.routeWebSocket('**/*', (ws) => ws.close());
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.pathname;
    if (endpoint === '/feedback' && request.method() === 'POST') {
      if (failSubmission) return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
      const item = { ...request.postDataJSON(), id: feedback.length + 1, status: 'NEW', internalNote: '', createdAt: '2026-11-08T11:00:00Z', updatedAt: '2026-11-08T11:00:00Z' };
      feedback.push(item); writes++;
      return route.fulfill({ status: 201, json: { id: item.id } });
    }
    if (endpoint === '/feedback/admin') {
      if (listMode === 'error') return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
      const items = listMode === 'empty' ? [] : feedback.filter((item) => (!url.searchParams.get('category') || item.category === url.searchParams.get('category')) && (!url.searchParams.get('status') || item.status === url.searchParams.get('status')));
      return route.fulfill({ json: { items, total: items.length, page: 1, limit: 20 } });
    }
    if (/^\/feedback\/admin\/\d+$/.test(endpoint)) {
      const item = feedback.find((item) => item.id === Number(endpoint.split('/').pop()));
      Object.assign(item, request.postDataJSON());
      return route.fulfill({ json: item });
    }
    if (['http://127.0.0.1:8080', 'http://127.0.0.1:3000'].includes(url.origin)) return route.continue();
    if (endpoint.includes('reservations')) return route.fulfill({ json: { data: [], total: 0, meta: { total: 0 } } });
    return route.fulfill({ json: [] });
  });
}
async function layout(page, label) {
  await page.locator('h1').waitFor();
  const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  assert.ok(dimensions.scroll <= dimensions.client + 1, `${label}: overflow ${JSON.stringify(dimensions)}`);
  assert.equal(await page.locator('h1').count(), 1, `${label}: one h1`);
}
(async () => {
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const language of ['en', 'vn']) {
      for (const width of [320, 390, 768, 1440, 1920]) {
        const context = await browser.newContext({ viewport: { width, height: 960 }, reducedMotion: 'reduce' });
        await mocks(context);
        await context.addCookies([{ name: 'lang', value: language, domain: '127.0.0.1', path: '/' }]);
        const page = await context.newPage();
        const errors = []; page.on('pageerror', (error) => errors.push(error.message));
        for (const route of ['/about', '/feedback/website', '/feedback/food']) {
          await page.goto(`http://127.0.0.1:8080${route}`);
          await page.waitForLoadState('networkidle');
          await layout(page, `${route} ${language} ${width}`);
          if (route === '/about') {
            assert.ok(await page.locator('main img').count() >= 6);
            await page.locator('main img').evaluateAll((images) => Promise.all(images.map((img) => img.decode().catch(() => {}))));
            assert.equal(await page.locator('main img').evaluateAll((images) => images.filter((image) => !image.naturalWidth).length), 0);
          }
          if (language === 'vn' && [390, 1440].includes(width)) await page.screenshot({ path: path.join(output, `${route.replaceAll('/', '-')}-${width}.png`), fullPage: true });
          results.push(`${route} ${language} ${width}: PASS`);
        }
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } }); await mocks(context);
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:8080/feedback/website');
    await page.getByRole('button', { name: 'Send feedback', exact: true }).click();
    await page.getByText('Please describe the issue in at least 10 characters.').waitFor();
    await page.getByLabel(/What happened/).fill('The menu search does not work on my phone.');
    failSubmission = true;
    await page.getByRole('button', { name: 'Send feedback', exact: true }).click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByLabel(/What happened/).inputValue(), 'The menu search does not work on my phone.');
    failSubmission = false;
    await page.getByRole('button', { name: 'Send feedback', exact: true }).click();
    await page.getByText('Thank you. We have received your feedback.').waitFor();
    assert.equal(writes, 1);
    console.log('Public viewport checks and form states passed; checking popup.');
    await page.clock.install();
    await page.goto('http://127.0.0.1:8080/about');
    await page.locator('h1').waitFor();
    await page.clock.fastForward(31_000);
    await page.getByRole('dialog').waitFor();
    await page.clock.runFor(500);
    assert.equal(await page.getByRole('link', { name: 'Create my account' }).getAttribute('href'), '/register');
    await page.screenshot({ path: path.join(output, 'registration-popup-390.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    assert.ok(await page.evaluate(() => localStorage.getItem('mixfood.registration-invitation-dismissed')));
    await page.reload(); await page.clock.fastForward(31_000);
    assert.equal(await page.getByRole('dialog').count(), 0);
    await context.close();
    results.push('Form validation, failed submission, retry, success, popup delay/Escape/cooldown: PASS');

    for (const width of [768, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 960 }, reducedMotion: 'reduce' }); await mocks(context);
      const page = await context.newPage(); await page.clock.install();
      await page.goto('http://127.0.0.1:8080/about'); await page.locator('h1').waitFor();
      await page.clock.fastForward(31_000); await page.getByRole('dialog').waitFor();
      const bounds = await page.getByRole('dialog').boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width && bounds.y >= 0 && bounds.y + bounds.height <= 960);
      await page.keyboard.press('Tab');
      assert.ok(await page.getByRole('dialog').evaluate((dialog) => dialog.contains(document.activeElement)));
      await page.screenshot({ path: path.join(output, `registration-popup-${width}.png`), animations: 'disabled' });
      await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
      results.push(`Popup ${width}, viewport bounds and keyboard focus: PASS`);
      await context.close();
    }

    console.log('Popup checks passed; checking admin.');
    for (const role of ['ADMIN', 'MANAGER', 'CASHIER']) {
      for (const width of [320, 768, 1440]) {
        const context = await browser.newContext({ viewport: { width, height: 960 } }); await mocks(context);
        const user = { id: 99, name: 'Local QA', email: 'qa@example.invalid', role };
        await context.addCookies([{ name: 'mixfood.access-token', value: 'local-qa-only', domain: '127.0.0.1', path: '/' }, { name: 'adminUser', value: encodeURIComponent(JSON.stringify(user)), domain: '127.0.0.1', path: '/' }]);
        await context.addInitScript((user) => { localStorage.setItem('mixfood.access-token', 'local-qa-only'); localStorage.setItem('adminUser', JSON.stringify(user)); if (!localStorage.getItem('mixfood.admin-language')) localStorage.setItem('mixfood.admin-language', 'en'); }, user);
        const page = await context.newPage();
        await page.goto('http://127.0.0.1:3000/?view=feedback', { timeout: 120_000 });
        if (role === 'CASHIER') {
          await page.waitForURL(/view=tables/);
          assert.equal(await page.getByRole('heading', { name: 'Customer feedback' }).count(), 0);
          results.push(`Admin CASHIER exclusion ${width}: PASS`); await context.close(); continue;
        }
        await page.getByRole('heading', { name: 'Customer feedback', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Review feedback' }).first().waitFor();
        await layout(page, `admin ${role} ${width}`);
        await page.getByRole('button', { name: 'Review feedback' }).first().click();
        await page.getByRole('dialog').waitFor();
        await page.getByRole('dialog').locator('select').selectOption('IN_PROGRESS');
        await page.getByRole('dialog').getByRole('textbox').fill('Reviewed by local QA.');
        await page.getByRole('button', { name: 'Save changes' }).click();
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        assert.equal(feedback[0].status, 'IN_PROGRESS');
        if (role === 'ADMIN' && width === 1440) await page.screenshot({ path: path.join(output, 'admin-feedback-1440.png'), fullPage: true });
        results.push(`Admin ${role} ${width}, long feedback and status update: PASS`);
        if (role === 'ADMIN' && width === 1440) {
          listMode = 'empty'; await page.getByRole('button', { name: 'Refresh', exact: true }).click();
          await page.getByText('No feedback matches these filters.').waitFor();
          listMode = 'error'; await page.getByRole('button', { name: 'Refresh', exact: true }).click();
          await page.getByText('Unable to load feedback.').waitFor();
          listMode = 'normal'; await page.getByRole('button', { name: 'Retry', exact: true }).click();
          await page.getByRole('button', { name: 'Review feedback' }).first().waitFor();
          results.push('Admin empty, error and retry states: PASS');
        }
        await page.evaluate(() => localStorage.setItem('mixfood.admin-language', 'vi'));
        await page.reload();
        await page.getByRole('heading', { name: 'Góp ý khách hàng', exact: true }).waitFor();
        await layout(page, `admin Vietnamese ${role} ${width}`);
        results.push(`Admin Vietnamese ${role} ${width}: PASS`);
        await context.close();
      }
    }
    fs.writeFileSync(path.join(output, 'results.txt'), results.join('\n'));
    console.log(`${results.length} checks passed. Evidence: ${output}`);
  } finally { await browser.close(); }
})().catch((error) => { console.error(error.stack); process.exitCode = 1; });
