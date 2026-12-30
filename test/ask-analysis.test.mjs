import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairFor, splitFor, windowFor } from '../site/js/ask/analysis.js';
import { evidenceFor, prepare } from '../tools/metrics.mjs';
import { loadSample } from '../tools/build.mjs';
import { demo } from '../tools/profiles.mjs';

const end = '2024-03-03';
const date = (offset) => new Date(Date.UTC(2024, 2, 3 - offset)).toISOString().slice(0, 10);
const packOf = (data, goals) => ({ data: { ...data, evidence: evidenceFor(data, end, goals) } });
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-12, value + ' ≠ ' + expected);

test('28 days uses the existing dashboard evidence including its preceding 90 days', () => {
  const pack = prepare(loadSample());
  for (const e of pack.data.evidence) assert.equal(windowFor(pack, e.id), e);
  const e = windowFor(pack, 'sleep_total');
  assert.deepEqual([e.days, e.included, e.priorDays, e.priorIncluded], [28, 26, 90, 89]);
  assert.deepEqual([e.start, e.end, e.status], ['2011-11-20', '2011-12-17', 'met']);
  assert.equal(windowFor(pack, 'weight').delta, null);
  assert.throws(() => windowFor(pack, 'weight', 8), RangeError);
  assert.throws(() => pairFor(pack, 'steps', 'hrv', 28, 2), RangeError);
});

test('custom windows require 70% separately in both periods, with an inclusive minimum goal', () => {
  for (const [days, minimum] of [
    [7, 5],
    [14, 10],
    [30, 21],
    [90, 63],
  ]) {
    const measure = (now, before) => {
      const activity_daily = [
        ...Array.from({ length: now }, (_, i) => ({ date: date(i), steps: 100 })),
        ...Array.from({ length: before }, (_, i) => ({ date: date(days + i), steps: 80 })),
      ];
      return windowFor(packOf({ activity_daily }, { steps: 100 }), 'steps', days);
    };
    const e = measure(minimum, minimum);
    assert.deepEqual([e.start, e.end, e.priorStart, e.priorEnd], [date(days - 1), end, date(2 * days - 1), date(days)]);
    assert.deepEqual([e.records.length, e.included, e.excluded], [days, minimum, days - minimum]);
    assert.deepEqual([e.priorDays, e.priorIncluded, e.priorTotal], [days, minimum, 80 * minimum]);
    assert.deepEqual([e.mean, e.status, e.prior, e.delta], [100, 'met', 80, 20]);
    const sparse = measure(minimum - 1, minimum);
    assert.deepEqual([sparse.mean, sparse.status, sparse.prior, sparse.delta], [100, 'insufficient', 80, null]);
    const noPrior = measure(minimum, minimum - 1);
    assert.deepEqual([noPrior.status, noPrior.prior, noPrior.delta], ['met', null, null]);
  }
});

test('strict goals use unrounded means, count zero and retain exact exclusion reasons', () => {
  const nutrition_daily = [0, 20, 10, 10, 10, 90, null].map((satfat_g, i) => ({
    date: date(6 - i),
    logged: i !== 5,
    satfat_g,
  }));
  const measure = () => windowFor(packOf({ nutrition_daily }, { satfat: 10 }), 'satfat', 7);
  const e = measure();
  assert.deepEqual([e.mean, e.total, e.included, e.status], [10, 50, 5, 'missed']);
  assert.deepEqual(e.records[0], { date: '2024-02-26', value: 0, reason: null });
  assert.deepEqual(e.records[5], { date: '2024-03-02', value: 90, reason: 'Incomplete log' });
  assert.deepEqual(e.records[6], { date: '2024-03-03', value: null, reason: 'No reading' });
  nutrition_daily[1].satfat_g = 19.99;
  assert.equal(measure().status, 'met');
});

test('shifted observations use exact calendar dates within the window, even over leap day and gaps', () => {
  const nutrition_daily = [0, 1, 2, 3, 4, 5, 6].map((alcohol_g) => ({
    date: date(6 - alcohol_g),
    logged: alcohol_g !== 1,
    alcohol_g,
  }));
  const sleep_daily = [10, 11, 12, 13, null, 15, 16].map((hrv_oura_ms, i) => ({
    date: date(6 - i),
    hrv_oura_ms,
  }));
  sleep_daily.splice(5, 1);
  const pack = packOf({ nutrition_daily, sleep_daily });
  const same = pairFor(pack, 'alcohol', 'hrv', 7);
  assert.deepEqual(
    same.pairs.map((p) => [p.x, p.y]),
    [
      [0, 10],
      [2, 12],
      [3, 13],
      [6, 16],
    ],
  );
  assert.ok(same.pairs.every((p) => p.date === p.yDate));
  const next = pairFor(pack, 'alcohol', 'hrv', 7, 1);
  assert.deepEqual(next.pairs, [
    { date: '2024-02-26', x: 0, y: 11, yDate: '2024-02-27' },
    { date: '2024-02-28', x: 2, y: 13, yDate: '2024-02-29' },
    { date: '2024-03-02', x: 5, y: 16, yDate: '2024-03-03' },
  ]);
  assert.equal(next.y.records[5].reason, 'Missing day');
  assert.deepEqual([next.n, next.correlation, next.lo, next.hi], [3, null, null, null]);
  assert.match(next.reason, /14/);
});

const paired = (y) =>
  packOf({
    activity_daily: Array.from({ length: 14 }, (_, i) => ({ date: date(13 - i), steps: i, exercise_min: y(i) })),
  });

test('Pearson and the approximate Fisher interval use only the complete pairs', () => {
  const pack = paired((i) => i % 2);
  const withGaps = packOf({
    activity_daily: [
      { date: date(15), steps: 8000, exercise_min: null },
      { date: date(14), steps: null, exercise_min: 45 },
      ...pack.data.activity_daily,
    ],
  });
  const result = pairFor(withGaps, 'steps', 'exercise_min');
  assert.equal(result.x.included, 15);
  assert.equal(result.y.included, 15);
  assert.equal(result.n, 14);
  assert.equal(result.reason, null);
  // x = 0..13, y alternating 0 and 1. Centered sums xx = 227.5, yy = xy = 3.5.
  near(result.correlation, 1 / Math.sqrt(65));
  near(result.lo, -0.4351931794879417);
  near(result.hi, 0.6142007187152846);
  const sparse = pairFor(pack, 'steps', 'exercise_min', 14, 1);
  assert.deepEqual([sparse.n, sparse.correlation, sparse.lo, sparse.hi], [13, null, null, null]);
});

test('constant values have no correlation and a perfect line has no finite Fisher transform', () => {
  const flat = pairFor(
    paired(() => 0.1),
    'exercise_min',
    'steps',
  );
  assert.deepEqual([flat.n, flat.correlation, flat.lo, flat.hi], [14, null, null, null]);
  assert.match(flat.reason, /vary/);
  const line = pairFor(
    paired((i) => 13 - i),
    'steps',
    'exercise_min',
  );
  assert.deepEqual([line.correlation, line.lo, line.hi], [-1, null, null]);
});

test('weekends minus weekdays excludes incomplete logs and needs two readings per group', () => {
  const nutrition_daily = [0, 10, 10, 80, 4, 10, 30].map((alcohol_g, i) => ({
    date: date(6 - i),
    logged: i !== 3,
    alcohol_g,
  }));
  const split = () => splitFor(packOf({ nutrition_daily }), 'alcohol', 7);
  const { weekdays, weekends, difference, reason } = split();
  assert.deepEqual(weekdays, { n: 4, mean: 6 });
  assert.deepEqual(weekends, { n: 2, mean: 20 });
  assert.equal(difference, 14);
  assert.equal(reason, null);
  nutrition_daily[6].logged = false;
  assert.equal(split().difference, null);
  assert.match(split().reason, /two/);
  nutrition_daily[5].logged = false;
  assert.deepEqual(split().weekends, { n: 0, mean: null });
});

test('missing measures and sparse profiles cannot acquire invented observations or targets', () => {
  const pack = demo('sleep');
  assert.equal(windowFor(pack, 'steps'), undefined);
  const missing = pairFor(pack, 'steps', 'hrv');
  assert.equal(missing.n, 0);
  assert.ok(missing.reason);
  assert.equal(splitFor(pack, 'steps').difference, null);
  const long = windowFor(pack, 'sleep_total', 90);
  assert.deepEqual([long.included, long.status, long.threshold, long.delta], [27, 'insufficient', null, null]);
  assert.equal(windowFor(pack, 'sleep_total', 14).status, 'observed');
});

test('stale sources preserve the ledger but suppress comparisons and verdicts without modifying inputs', () => {
  const pack = prepare(loadSample());
  const metric = pack.data.evidence.find((e) => e.id === 'steps');
  metric.stale = true;
  const original = structuredClone(metric);
  for (const days of [28, 30]) {
    const e = windowFor(pack, 'steps', days);
    assert.deepEqual([e.included, e.status, e.delta, e.stale], [days, 'insufficient', null, true]);
    const result = pairFor(pack, 'hrv', 'steps', days);
    assert.ok(result.n >= 14);
    assert.deepEqual([result.correlation, result.lo, result.hi], [null, null, null]);
    assert.match(result.reason, /stale/);
    assert.equal(splitFor(pack, 'steps', days).difference, null);
  }
  assert.deepEqual(metric, original);
  pack.data.gates.find((g) => g.id === 'hrv').stale = true;
  assert.equal(windowFor(pack, 'hrv').delta, null);
});
