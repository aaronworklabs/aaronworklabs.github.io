import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { dashboard, loadSample, render } from '../tools/build.mjs';
import { prepare } from '../tools/metrics.mjs';
import { quality } from '../tools/quality.mjs';
import { demo } from '../tools/profiles.mjs';

test('a single offline file opens every tab and exposes source rows without saving', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sample-dashboard-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'dashboard.html');
  fs.writeFileSync(file, await dashboard());
  const browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  );
  t.after(() => browser.close());
  for (const [width, colorScheme] of [
    [390, 'dark'],
    [390, 'light'],
    [1512, 'light'],
    [1512, 'dark'],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: 768 },
      colorScheme,
      offline: true,
      hasTouch: width === 390,
    });
    const errors = [];
    page.on('request', (req) => {
      if (!req.url().startsWith('file:')) errors.push(req.url());
    });
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.goto(pathToFileURL(file).href);
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.ready === 'yes' ||
        !document.getElementById('dash-root').hidden ||
        document.getElementById('loading').textContent.includes('Unable'),
    );
    assert.deepEqual(errors, []);
    await page.waitForSelector('[data-ready="yes"]');
    assert.equal(await page.locator('input[type="password"],input[type="text"],#pe-save,#re-save').count(), 0);
    const main = page.locator('#review-satfat');
    assert.match(await main.innerText(), /26[.]8/);
    assert.match(await main.innerText(), /27\/28/);
    const slider = main.locator('svg[role=slider]');
    if (width === 390) {
      await slider.tap({ position: { x: 4, y: 35 } });
      assert.equal(await slider.getAttribute('aria-valuenow'), '1');
    }
    await slider.press('Home');
    assert.match(await slider.getAttribute('aria-valuetext'), /Nov 20, 2011/);
    await slider.press('ArrowRight');
    assert.match(await slider.getAttribute('aria-valuetext'), /Nov 21, 2011/);
    await main.getByRole('button', { name: 'How was this calculated?' }).press('Enter');
    assert.match(await page.locator('#source-method').innerText(), /724.2 ÷ 27 = 26.8222/);
    assert.match(await page.locator('#source-method').innerText(), /Nov 26.*incomplete log/);
    assert.equal(JSON.parse(await page.locator('#source-row').textContent()).length, 118);
    await page.keyboard.press('Escape');
    await page.click('#experiment summary');
    await page.getByRole('button', { name: 'Set 52 g' }).click();
    assert.match(await page.locator('#experiment output').innerText(), /Target missed/);
    await page.getByRole('button', { name: 'Reset' }).click();
    assert.match(await page.locator('#experiment output').innerText(), /Target met/);
    await page.click('a[href="#review-satfat"]');
    await page.reload();
    await page.waitForSelector('[data-ready="yes"]');
    assert.ok(page.url().endsWith('#review-satfat'));
    if (width === 1512) {
      const height = await page.locator('#dash-root').evaluate((el) => el.scrollHeight);
      assert.ok(height >= 1100 && height <= 2304, 'Overview height ' + height);
    }
    await page.click('#inspect');
    const value = page.locator('#ov-now [data-source="assessments"][data-field="refreshed"]');
    await value.press('Enter');
    assert.equal(await page.locator('#source-dialog').isVisible(), true);
    const row = JSON.parse(await page.locator('#source-row').textContent());
    assert.equal(row.id, 'build');
    assert.equal(await page.locator('#source-summary dd').nth(1).textContent(), row.refreshed);
    await page.keyboard.press('Escape');
    const tabs = page.getByRole('tab');
    assert.equal(await tabs.count(), 9);
    for (const tab of await tabs.all()) {
      await tab.click();
      const id = await tab.getAttribute('aria-controls');
      if (!['tab-overview', 'tab-ask'].includes(id))
        await page.waitForFunction(() =>
          [...document.querySelectorAll('[role=tabpanel]:not([hidden]) [data-draw]')].some((el) => el.reads),
        );
      if (id === 'tab-ask') {
        const ask = async (q) => {
          await page.fill('#ask-query', q);
          await page.press('#ask-query', 'Enter');
          await page.waitForFunction((text) => document.querySelector('#ask-history button')?.textContent === text, q);
        };
        await ask('What was my average sleep duration?');
        assert.match(await page.locator('#ask-result h3').textContent(), /435[.]7/);
        await ask('What about the last 7 days?');
        assert.match(await page.locator('#ask-result h3').textContent(), /427[.]2/);
        await page.click('#ask-result .ask-disclose > summary');
        await page.click('#ask-result .ask-records .ask-tag');
        assert.match(await page.locator('#source-summary').innerText(), /2563 ÷ 6 = 427[.]1667/);
        await page.keyboard.press('Escape');
        await ask('Did sleep and HRV move together over 90 days?');
        assert.ok((await page.locator('#ask-result .ask-plot circle').count()) > 70);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        await page.click('#ask-clear');
        assert.equal(await page.locator('#ask-history button').count(), 0);
        assert.equal(await page.locator('#ask-result .ask-stamp span').first().textContent(), 'Worked example');
      }
      if (id === 'tab-sleep') {
        assert.match(
          await page.locator('[data-draw=lv_tiles] .hd-tile').last().textContent(),
          /Inconclusive.*3.9.*95% interval.*587/s,
        );
        assert.match(await page.locator('[data-draw=sleep_goal]').textContent(), /26.28 nights.*Target met/);
        const hrv = page.locator('[data-draw=ch_hrv] svg[role=slider]');
        await hrv.press('Home');
        const start = await hrv.getAttribute('aria-valuetext');
        await hrv.press('ArrowRight');
        assert.notEqual(await hrv.getAttribute('aria-valuetext'), start);
      }
      if (id === 'tab-activity') {
        assert.deepEqual(await page.locator('[data-draw=hr_count]').allTextContents(), ['(57)', '(30)', '(35)']);
        const recovery = page.locator('[data-draw=ch_hrr_apple] svg[role=slider]');
        await recovery.press('End');
        assert.match(await recovery.getAttribute('aria-valuetext'), /Dec 17, 2011.*Unmatched workout/);
      }
      if (id === 'tab-body') {
        assert.equal(await page.locator('#scan-conflicts tbody tr').count(), 7);
        assert.match(await page.locator('[data-draw=bd_bf]').textContent(), /withheld/);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    }
    await page.click('#tb-body');
    assert.equal(await page.locator('#dx-next input:enabled').count(), 0);
    await page.click('#tb-overview');
    for (const summary of await page.locator('#tab-overview > details > summary').all()) await summary.click();
    await page.waitForSelector('[data-draw=t_ov_goals] tr');
    assert.match(await page.locator('[data-draw=t_ov_lean]').innerText(), /Withheld/);
    assert.match(await page.locator('[data-draw=t_ov_goals]').innerText(), /26.8/);
    const brokenLinks = await page
      .locator('a[href^="#"]')
      .evaluateAll((links) => links.filter((a) => !document.getElementById(a.hash.slice(1))).map((a) => a.hash));
    assert.deepEqual(brokenLinks, []);
    await page.click('#inspect');
    assert.equal(await page.locator('[data-inspectable]').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }

  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) errors.push(r.url());
  });
  const open = async (pack) => {
    const f = path.join(folder, 'scenario.html');
    fs.writeFileSync(f, await render(pack));
    await page.goto(pathToFileURL(f).href);
    await page.waitForSelector('[data-ready=yes]');
    assert.deepEqual(errors, []);
  };
  for (const [last, amount, status] of [
    [24, '24.0', 'met'],
    [51, '25.0', 'met'],
    [52, '25.0', 'missed'],
  ]) {
    const raw = loadSample();
    const logs = raw.data.nutrition_daily.slice(-28);
    logs.forEach((r) => Object.assign(r, { logged: true, satfat_g: 24, exclude_reason: null }));
    logs.at(-1).satfat_g = last;
    await open(quality(prepare(raw)));
    const row = page.locator('.ledger-row').filter({ hasText: 'Saturated fat' });
    assert.ok((await row.innerText()).includes(amount + ' g/day'));
    assert.ok((await row.innerText()).includes('Target ' + status));
    await row.locator('button').click();
    assert.match(await page.locator('#source-method').textContent(), new RegExp('Target ' + status));
    await page.keyboard.press('Escape');
    await page.click('#inspect');
    await page.click('#tb-food');
    for (const selector of [
      '[data-source=gates][data-where="id=satfat"][data-field=last28_mean]',
      '[data-draw=sw_tiles] [data-field=sfa_g]',
    ]) {
      const el = page.locator('#tab-food ' + selector).first();
      await el.waitFor();
      assert.equal(await el.textContent(), amount);
      await el.click();
      assert.ok((await page.locator('#source-method').innerText()).includes('Target ' + status));
      await page.keyboard.press('Escape');
    }
    for (const sel of ['[data-draw=nu_status][data-k=satfat]', '[data-draw=sw_tiles] .hd-tile:first-child']) {
      assert.ok((await page.locator(sel).textContent()).includes('Target ' + status));
    }
  }
  for (const name of ['sleep', 'food', 'mfp', 'sparse', 'mixed', 'boundary', 'changed']) {
    const pack = demo(name);
    await open(pack);
    assert.deepEqual(
      await page.getByRole('tab').allTextContents(),
      ['overview', 'ask', ...pack.profile.tabs.slice(1)].map((t) => t[0].toUpperCase() + t.slice(1)),
    );
    assert.equal(await page.locator('#ov-protocols,#experiment').count(), 0);
    for (const tab of pack.profile.tabs) await page.click('#tb-' + tab);
    if (name === 'sleep') {
      assert.equal(await page.locator('#tb-food').count(), 0);
      assert.match(await page.locator('#tab-data').innerText(), /food diary/);
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
});

test('Ask deep link, opt-in, interpretation and fallback with a simulated device model in offline Chrome', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sample-ask-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'dashboard.html');
  fs.writeFileSync(file, await dashboard());
  const browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  );
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) errors.push(r.url());
  });
  await page.addInitScript(() => {
    window.calls = [];
    Object.defineProperty(window, 'LanguageModel', {
      value: {
        async availability() {
          return 'available';
        },
        async create() {
          return {
            destroy() {},
            async prompt(text) {
              window.calls.push(text);
              if (window.calls.length === 1) return JSON.stringify({ kind: 'metric', ids: ['steps'], days: 7, lag: 0 });
              if (window.calls.length === 2)
                return JSON.stringify({ kind: 'metric', ids: ['sleep_total'], days: 7, lag: 0 });
              return JSON.stringify({ kind: 'metric', ids: ['sodium'], days: 7, lag: 0 });
            },
          };
        },
      },
    });
  });
  await page.goto(pathToFileURL(file).href + '#tab-ask');
  await page.waitForSelector('#ask-enable');
  assert.equal(await page.locator('#tb-ask').getAttribute('aria-selected'), 'true');
  assert.equal(await page.evaluate(() => window.calls.length), 0);
  await page.click('#ask-enable');
  await page.waitForSelector('#ask-mode[data-enabled]');
  async function ask(q) {
    await page.fill('#ask-query', q);
    await page.press('#ask-query', 'Enter');
    await page.waitForFunction((text) => document.querySelector('#ask-history button')?.textContent === text, q);
    return page.locator('#ask-result').innerText();
  }
  assert.match(await ask('How much shut-eye am I getting on a typical night?'), /Gemini Nano.*435[.]7/s);
  assert.match(await ask('How many steps did I take last week?'), /43,027.*interpreted this differently/s);
  assert.match(await ask('Should I take medication for cholesterol?'), /Diagnosis/);
  const calls = await page.evaluate(() => window.calls);
  assert.equal(calls.length, 3);
  assert.doesNotMatch(calls[2], /shut-eye|2011-12|sleep_daily|435[.]7/);
  await page.click('#ask-enable');
  assert.equal(await page.locator('#ask-mode[data-enabled]').count(), 0);
  await page.reload();
  await page.waitForSelector('#ask-query');
  assert.equal(await page.locator('#ask-history button').count(), 0);
  assert.deepEqual(errors, []);
});
