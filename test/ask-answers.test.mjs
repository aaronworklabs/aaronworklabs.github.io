import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../site/vendor/d3.min.js';
import { answer } from '../site/js/ask/answers.js';
import { loadSample } from '../tools/build.mjs';
import { evidenceFor, prepare } from '../tools/metrics.mjs';
import { demo } from '../tools/profiles.mjs';

const sample = prepare(loadSample());
const ask = (kind, ids = [], { pack = sample, days = 28, lag = 0, question = '' } = {}) =>
  answer(pack, { kind, ids, days, lag }, question);

test('target summary counts only assessed goals and reports the exact strict boundary', () => {
  const summary = ask('summary');
  assert.equal(summary.title, '3 of 6 targets missed');
  assert.deepEqual(summary.table.rows[0], ['Saturated fat', '26.8 g/day', '< 25 g/day', '27/28', 'Missed']);
  const pack = demo('changed');
  assert.match(ask('metric', ['satfat'], { pack }).body, /Target missed .*Exactly at the threshold/);
  assert.match(ask('summary', [], { pack, days: 90 }).title, /No goals can be assessed/);
  assert.equal(ask('summary', [], { pack, days: 90 }).table.rows[0][4], 'Withheld');
});

test('rolling scenarios preserve strict and inclusive totals, excluding gaps from the new denominator', () => {
  const steps = ask('pace', ['steps']);
  assert.equal(steps.budget, 28 * 8000 - 143821);
  assert.equal(steps.detail.rows.filter((row) => row[1] === 'Leaves window').length, 7);
  assert.deepEqual(steps.detail.rows[7].slice(0, 2), ['2011-11-27', 'Stays']);
  assert.match(steps.title, /at least 80,179 steps/);
  const sleep = ask('pace', ['sleep_total']);
  assert.equal(sleep.budget, 2873.9);
  assert.deepEqual(sleep.table.rows[0], ['≥ 435 min', 8436.1, 7, 26]);
  assert.match(sleep.title, /at least 2,873\.9 min/);
  assert.match(sleep.body, /Dec 24, 2011/);
  assert.match(sleep.body, /about 410/);
  const fat = ask('pace', ['satfat']);
  assert.equal(fat.budget, 120.2);
  assert.match(fat.title, /below 120\.2 g$/);
  assert.equal(ask('pace', ['satfat'], { pack: demo('boundary') }).budget, 196);
  assert.equal(ask('pace', ['satfat'], { pack: demo('changed') }).budget, 168);
});

test('zero budget has opposite meanings for a strict maximum and an inclusive minimum', () => {
  const dates = Array.from({ length: 28 }, (_, i) => '2024-02-' + String(i + 1).padStart(2, '0'));
  const data = {
    nutrition_daily: dates.map((date) => ({ date, logged: true, satfat_g: 0.1 })),
    activity_daily: dates.map((date) => ({ date, steps: 4 })),
  };
  data.evidence = evidenceFor(data, dates.at(-1), { satfat: 0.075, steps: 3 });
  const pack = { data };
  const fat = ask('pace', ['satfat'], { pack });
  assert.equal(fat.budget, 0);
  assert.equal(fat.table.rows[0][0], '< 0.075 g/day');
  assert.match(fat.title, /out of reach/);
  const steps = ask('pace', ['steps'], { pack });
  assert.equal(steps.budget, 0);
  assert.match(steps.title, /already cover/);
});

test('the lab view distinguishes abbreviations, word fragments, non-HDL and HDL', () => {
  const labs = (question) => ask('labs', [], { question }).table.rows;
  const names = (q) => labs(q).map((r) => r[0]);
  assert.equal(labs('How did my health labs change?').length, 15);
  assert.deepEqual(names('What was ALT in my labs?'), ['Alanine Aminotransferase (ALT)']);
  assert.deepEqual(names('What is my non-HDL cholesterol?'), ['Non-HDL Cholesterol']);
  assert.deepEqual(names('Compare non-HDL and HDL'), ['HDL-Cholesterol', 'Non-HDL Cholesterol']);
  assert.deepEqual(names('Apo B and A1c'), ['Apolipoprotein B (ApoB)', 'Hemoglobin A1c (HbA1c)']);
  assert.deepEqual(labs('Which labs were out of range?'), [['LDL-Cholesterol', '2011-10-12', '104 mg/dL', '< 100']]);
});

test('same-day and next-day answers report distinct samples and describe the direction without causation', () => {
  const ids = ['alcohol', 'hrv'];
  const same = ask('pair', ids);
  assert.match(same.title, /No clear linear relationship/);
  assert.match(same.body, /same-day HRV across 25 complete pairs/);
  assert.match(same.body, /Pearson r = \+0\.089/);
  const next = ask('pair', ids, { lag: 1 });
  assert.match(next.title, /followed by lower HRV the next day/);
  assert.match(next.body, /Pearson r = -0\.438/);
  assert.match(next.body, /Approximate 95% interval -0\.715 to -0\.042/);
  assert.match(next.body, /cannot establish cause/);
  assert.equal(next.detail.rows.length, 24);
  assert.deepEqual(next.detail.rows.at(-1), ['2011-12-16', 0, '2011-12-17', 57.7]);
  const short = ask('pair', ids, { days: 7, lag: 1 });
  assert.match(short.body, /14 complete pairs/);
  assert.doesNotMatch(short.body, /Pearson|interval/);
  assert.equal(short.plot, null);
});

test('saved model estimates, observed training days and scan disputes retain distinct units and samples', () => {
  const model = ask('model');
  assert.deepEqual(model.table.rows, [
    ['Sleep', 587, '+3.9%', '-0.2% to +7.9%'],
    ['Food', 640, '-0.2%', '-3.4% to +2.9%'],
  ]);
  assert.match(model.body, /Both 95% intervals include zero/);
  const lifts = ask('training', [], { days: 7 });
  assert.equal(lifts.title, '3 recorded lifting days');
  assert.equal(lifts.table.rows.length, 5);
  assert.deepEqual(lifts.table.rows[2], ['Deadlift', 1, '310 lb']);
  assert.equal(ask('scans').table.rows.length, 7);
});

test('profile subsets deduplicate missing dates, omit unsupported panels and withhold sparse scenarios', () => {
  const pack = demo('sleep');
  const gaps = ask('gaps', [], { pack });
  assert.match(gaps.title, /^1 date has/);
  assert.equal(gaps.table.rows.length, 3);
  assert.ok(gaps.table.rows.every((row) => row[2] === 'Feb 14 · Missing day'));
  assert.match(ask('summary', [], { pack }).title, /No personal targets/);
  assert.match(ask('pace', ['sleep_total'], { pack }).title, /No target/);
  for (const kind of ['labs', 'scans', 'model', 'training']) {
    assert.match(ask(kind, [], { pack }).title, /unavailable/);
  }
  assert.match(ask('pair', ['alcohol', 'hrv'], { pack }).title, /unavailable/);
  const stale = demo('boundary');
  stale.data.evidence.find((e) => e.id === 'satfat').stale = true;
  assert.equal(ask('pace', ['satfat'], { pack: stale }).title, 'Scenario withheld');
});

test('reported totals show exclusions and never multiply an average by unrecorded days', () => {
  assert.equal(ask('total', ['steps'], { days: 7 }).title, '43,027 steps recorded');
  const report = ask('total', ['kcal']);
  const complete = sample.data.nutrition_daily.slice(-28).filter((row) => row.logged);
  assert.equal(complete.length, 27);
  assert.match(report.body, /partial total/);
  assert.equal(
    report.metrics[0].total,
    complete.reduce((s, r) => s + r.kcal, 0),
  );
});
