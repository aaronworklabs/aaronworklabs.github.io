import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../site/vendor/d3.min.js';
import { logCalendar, logFreshness } from '../site/js/lib/chart-calendar.js';
import { chartCursor, cursorIndex, timeline } from '../site/js/lib/chart-cursor.js';
import { workoutGroup } from '../site/js/lib/chart-workouts.js';
import { pointsOf } from '../site/js/lib/charts.js';
import { dash } from '../site/js/lib/dash.js';
import { nutritionStatus } from '../site/js/tabs/food/coverage.js';
import { associationLabel } from '../site/js/tabs/sleep/levers.js';

const sample = (file) => JSON.parse(readFileSync(new URL(`../sample/data/${file}.json`, import.meta.url)));

test('time cursors cannot borrow a missing weight from the following day', () => {
  const rows = sample('weight_daily').reverse();
  const series = ['weight_lb', 'weight_7d', 'trend_29d'].map((name) => ({ name, pts: pointsOf(rows, name) }));
  const times = timeline(series);
  const at = (day) => times.find((d) => d.time === Date.parse(day)).values.map((d) => d.track.name);
  assert.deepEqual(at('2011-12-15'), ['weight_7d', 'trend_29d']);
  assert.ok(at('2011-12-16').includes('weight_lb'));
  assert.ok(times.every((d, i) => i === 0 || d.time > times[i - 1].time));
});

test('a missing coordinate or measurement is omitted while a real zero remains visible', () => {
  const pts = [
    { x: null, y: 10 },
    { x: new Date('invalid'), y: 10 },
    { x: new Date('2024-03-01'), y: null },
    { x: new Date('2024-03-02'), y: 0 },
  ];
  const result = timeline([{ pts }]);
  assert.equal(result.length, 1);
  assert.equal(result[0].time, Date.parse('2024-03-02'));
  assert.equal(result[0].values[0].point.y, 0);
});

test('Apple recovery splits by explicit workout type including unmatched readings', () => {
  const rows = sample('hrr_sessions').filter((r) => r.kind === 'apple');
  const counts = {};
  for (const r of rows) {
    const group = workoutGroup(r.workout_type);
    counts[group] = (counts[group] || 0) + 1;
  }
  assert.deepEqual(counts, { run: 57, walk: 30, unmatched: 35 });
  assert.equal(workoutGroup('Swimming'), 'other');
  assert.equal(workoutGroup(null), 'unmatched');
});

test('coverage retains prior years, zeros and a missing interior day in the denominator', () => {
  const rows = Array.from({ length: 28 }, (_, i) => ({
    date: `2024-02-${String(i + 1).padStart(2, '0')}`,
    logged: true,
    satfat_g: 0,
  }));
  rows.splice(16, 1);
  const calendar = logCalendar([{ date: '2023-12-31', logged: true }, ...rows.reverse()]);
  assert.deepEqual(calendar.years, ['2024', '2023']);
  const days = calendar
    .weeks('2024')
    .flatMap((w) => w.days)
    .filter((r) => r.date.startsWith('2024-02'));
  assert.equal(days.length, 28);
  assert.equal(days.filter((d) => d.logged).length, 27);
  assert.equal(days[16].exclude_reason, 'missing day');
  assert.equal(calendar.weeks('2023')[0].full.length, 1);
  assert.deepEqual(logCalendar([]).weeks('2023'), []);
});

test('equivalent full logs agree across providers and age out after day 30', () => {
  for (const source of ['Cronometer', 'MFP']) {
    const rows = [
      { source, date: '2024-05-01', logged: true },
      { source, date: '2024-05-06', logged: false },
    ];
    assert.deepEqual(logFreshness(rows, new Date('2024-05-31')), { latest: '2024-05-01', current: true });
    assert.equal(logFreshness(rows, new Date('2024-06-01')).current, false);
  }
});

test('the two Food summaries receive the decision even when display rounding hides a boundary', () => {
  const row = {
    id: 'satfat',
    unit: 'g/day',
    op: '<',
    threshold: 25,
    included: 27,
    days: 28,
    start: '2024-05-01',
    end: '2024-05-28',
  };
  for (const [mean, status] of [
    [24.999, 'met'],
    [25, 'missed'],
  ]) {
    dash.load({ data: { evidence: [{ ...row, mean, status }] } });
    assert.match(nutritionStatus('satfat'), new RegExp(`Target ${status} .*under 25 g/day .*27/28 days`));
  }
});

test('an interval crossing zero remains inconclusive even with a contradictory supplied label', () => {
  const drink = sample('levers').find((r) => r.id === 'lv_drinks_hrv_ln');
  assert.equal(drink.effect.toFixed(1), '3.9');
  assert.equal(associationLabel(drink), 'Inconclusive');
  assert.equal(associationLabel({ ...drink, verdict: 'clear', q: 0.01 }), 'Inconclusive');
  assert.equal(associationLabel({ ...drink, ci_lo: 0, verdict: 'clear', q: 0.01 }), 'Inconclusive');
  assert.equal(associationLabel({ ...drink, ci_lo: 1, verdict: 'clear', q: 0.01 }), 'Association');
  assert.equal(associationLabel({ ...drink, ci_lo: null }), 'Incomplete estimate');
});

test('a single keyboard stop exposes point values and bounds without stealing Tab', () => {
  const attrs = {},
    events = {};
  const svg = {
    attr(k, v) {
      attrs[k] = v;
      return this;
    },
    on(k, v) {
      events[k] = v;
      return this;
    },
  };
  let shown;
  chartCursor(svg, {
    last: 9,
    describe: (i) => ['Value', String(i)],
    show: (i) => {
      shown = i;
    },
    hide: () => {
      shown = null;
    },
  });
  assert.equal(attrs.role, 'slider');
  events['focus.cursor']();
  assert.equal(shown, 9);
  for (const [key, value] of [
    ['Home', 0],
    ['ArrowLeft', 0],
    ['ArrowRight', 1],
    ['End', 9],
    ['ArrowUp', 9],
  ]) {
    events['keydown.cursor']({ key, preventDefault() {} });
    assert.equal(shown, value);
    assert.equal(attrs['aria-valuetext'], 'Value. ' + value);
  }
  assert.equal(cursorIndex('Tab', 1, 9), null);
  events['keydown.cursor']({ key: 'Escape' });
  assert.equal(shown, null);
});
