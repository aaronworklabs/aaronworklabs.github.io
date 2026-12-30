import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSample } from '../tools/build.mjs';
import { prepare } from '../tools/metrics.mjs';
import { quality } from '../tools/quality.mjs';

test('all seven quality reports reconcile, including intermittent weight and event sampling', () => {
  const pack = loadSample(),
    ready = quality(prepare(pack));
  assert.deepEqual(ready.data.quality, pack.data.quality);
  assert.deepEqual(ready.data.freshness, pack.data.freshness);
  const gaps = (name) => ready.data.quality.find((r) => r.source === name).known_gaps;
  assert.match(gaps('Withings'), /^11 of 28/);
  assert.match(gaps('Cronometer'), /^1 of 28/);
  assert.match(gaps('Lab results'), /4 event dates/);
  assert.match(gaps('Oura'), /^2 of 28/);
});
test('bad event identity, impossible sleep duration and future dates are rejected', () => {
  for (const [edit, error] of [
    [(d) => d.labs.push({ ...d.labs[0] }), /duplicate key/],
    [(d) => (d.sleep_daily[0].total_min = 1501), /total_min out of range/],
    [(d) => (d.training_lifts[0].date = '2012-01-02'), /invalid date/],
    [(d) => d.evidence[0].included--, /coverage mismatch/],
    [(d) => d.freshness.pop(), /seven distinct/],
  ]) {
    const pack = prepare(loadSample());
    edit(pack.data);
    assert.throws(() => quality(pack), error);
  }
});
