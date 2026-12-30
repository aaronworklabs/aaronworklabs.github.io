import { prepare } from '../tools/metrics.mjs';
import { quality } from '../tools/quality.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSample, dashboard, loadSample } from '../tools/build.mjs';

test('the build rejects unreviewed changes to records, annotations and checklists', () => {
  const pack = loadSample();
  checkSample(pack);
  for (const key of ['data', 'text', 'rows']) {
    assert.throws(() => checkSample({ ...pack, [key]: { ...pack[key], extra: 'changed' } }), /Unreviewed sample/);
  }
});

test('two builds match, include the D3 license and load no remote resources', async () => {
  const html = await dashboard();
  assert.ok(html === (await dashboard()));
  for (const term of [
    '/api/',
    'indexedDB',
    'localStorage',
    'sessionStorage',
    'type="password"',
    '<script src=',
    '<link rel="stylesheet"',
  ]) {
    assert.ok(!html.includes(term), term);
  }
  assert.ok(html.includes("connect-src 'none'"));
  assert.ok(html.includes('Copyright 2010-2026 Mike Bostock'));
  assert.ok(html.includes('Fictional data'));
});

test('every panel has its sample labels and internal link targets', async () => {
  const html = await dashboard();
  const { pack, panels } = JSON.parse(
    html.match(/<script type="application\/json" id="example">([\s\S]*?)<\/script>/)[1],
  );
  const raw = loadSample();
  assert.deepEqual(pack, quality(prepare(raw)));
  for (const key of ['sleep_daily', 'nutrition_daily', 'activity_daily', 'weight_daily', 'dexa_scans'])
    assert.deepEqual(pack.data[key], raw.data[key]);
  assert.equal(Object.keys(panels).length, 9);
  const markup = Object.values(panels).join('\n');
  for (const [, name] of markup.matchAll(/data-(?:text|options)="([^"]+)"/g)) {
    assert.ok(Object.hasOwn(pack.text, name), name);
  }
  for (const [, target] of [...Object.values(pack.text), markup].join('\n').matchAll(/href="#([^"]+)"/g)) {
    assert.ok(markup.includes(`id="${target}"`), target);
  }
  assert.ok(!JSON.stringify(pack).includes('https://'));
  assert.ok(!JSON.stringify(pack).includes('Sample note:'));
});
