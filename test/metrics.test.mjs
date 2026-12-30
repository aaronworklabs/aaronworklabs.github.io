import assert from 'node:assert/strict';
import test from 'node:test';
import { loadSample } from '../tools/build.mjs';
import { evidenceFor, prepare } from '../tools/metrics.mjs';
import { validate } from '../tools/reconcile.mjs';

const get = (rows, id) => rows.find((r) => r.id === id);
const complete = () => {
  const pack = loadSample();
  const period = pack.data.nutrition_daily.filter((r) => r.date >= '2011-11-20' && r.date <= '2011-12-17');
  assert.equal(period.length, 28);
  for (const r of period) Object.assign(r, { logged: true, satfat_g: 24, exclude_reason: null });
  return { pack, period };
};
const allChecks = { passed: 47, total: 47 };

test('the committed summaries and regenerated output independently pass every comparison', () => {
  const pack = loadSample();
  assert.deepEqual(validate(pack), allChecks);
  const result = prepare(pack);
  assert.deepEqual(validate(result), allChecks);
  const fat = get(result.data.evidence, 'satfat');
  assert.equal(fat.start, '2011-11-20');
  assert.equal(fat.end, '2011-12-17');
  assert.equal(fat.total, 724.2);
  assert.equal(fat.mean, 724.2 / 27);
  assert.equal(fat.included, 27);
  assert.equal(fat.excluded, 1);
  assert.deepEqual(
    fat.records.filter((r) => r.reason),
    [{ date: '2011-11-26', value: 36.5, reason: 'Incomplete log' }],
  );
  assert.equal(get(result.data.evidence, 'sleep_total').status, 'met');
  assert.equal(get(result.data.assessments, 'a_2').status, 'At least 7 h 15 min');
  assert.equal(pack.data.evidence, undefined);
  assert.deepEqual(prepare(result), result);
});

test('one changed day flips every saturated-fat conclusion at the strict boundary', () => {
  const { pack, period } = complete();
  const before = prepare(pack);
  period[8].satfat_g = 52;
  const after = prepare(pack);
  for (const [result, mean, status, goal, label] of [
    [before, 24, 'met', 'ok', 'Under 25 g/day'],
    [after, 25, 'missed', 'off', 'At or above 25 g/day'],
  ]) {
    const d = result.data;
    assert.deepEqual(validate(result), allChecks);
    const fat = get(d.evidence, 'satfat');
    assert.equal(fat.status, status);
    assert.equal(fat.total, mean * 28);
    assert.equal(fat.included, 28);
    assert.equal(get(d.gates, 'satfat').last28_mean, mean);
    assert.equal(get(d.assessments, 'm_sfa').l4w, mean);
    assert.equal(get(d.assessments, 'g_1').status, goal);
    assert.equal(get(d.assessments, 'a_1').status, label);
    assert.equal(get(d.nutrient_sources, 'sum_l4w').sfa_g, mean);
  }
  const rest = (p) => p.data.evidence.filter((e) => e.id !== 'satfat');
  assert.deepEqual(rest(before), rest(after));
});

test('a stale summary or impossible denominator fails even without a file integrity check', () => {
  for (const [key, bad, expected] of [
    ['sfa_g', 23.6, 26.8],
    ['days', 62, 27],
  ]) {
    const pack = loadSample();
    get(pack.data.nutrient_sources, 'sum_l4w')[key] = bad;
    assert.throws(
      () => validate(pack),
      (err) =>
        err.message.includes(
          'sum_l4w.' + key + ' 2011-11-20 through 2011-12-17: expected ' + expected + ', observed ' + bad,
        ),
    );
  }
  assert.deepEqual(validate(loadSample()), allChecks);
});

test('an interior gap changes the denominator without discarding history or treating missing as zero', () => {
  const { pack, period } = complete();
  const before = prepare(pack).data;
  const zero = period[5],
    gap = period[3];
  zero.satfat_g = 0;
  pack.data.nutrition_daily = pack.data.nutrition_daily.filter((r) => r !== gap).reverse();
  const after = prepare(pack).data;
  const fat = get(after.evidence, 'satfat');
  assert.equal(fat.included, 27);
  assert.equal(fat.mean, (26 * 24) / 27);
  assert.deepEqual(fat.records[3], { date: gap.date, value: null, reason: 'Missing day' });
  assert.deepEqual(fat.records[5], { date: zero.date, value: 0, reason: null });
  assert.equal(fat.prior, get(before.evidence, 'satfat').prior);
  for (const id of ['sum_p12w', 'sum_y1'])
    assert.deepEqual(get(after.nutrient_sources, id), get(before.nutrient_sources, id));
  assert.deepEqual(validate({ data: after }), allChecks);
});

test('sleep and fat verdicts use raw means, including values rounded to the same display', () => {
  const rows = Array.from({ length: 28 }, (_, i) => ({
    date: '2024-02-' + String(i + 2).padStart(2, '0'),
    total_min: 435,
    satfat_g: 25,
    logged: true,
  }));
  const evaluate = () =>
    evidenceFor({ sleep_daily: rows, nutrition_daily: rows }, '2024-02-29', { sleep_total: 435, satfat: 25 }).map(
      (e) => e.status,
    );
  assert.deepEqual(evaluate(), ['met', 'missed']);
  rows[4].total_min = 434.9;
  rows[4].satfat_g = 24.9;
  assert.deepEqual(evaluate(), ['missed', 'met']);
  rows.length = 20;
  assert.deepEqual(evaluate(), ['missed', 'met']);
  rows.pop();
  assert.deepEqual(evaluate(), ['insufficient', 'insufficient']);
});

test('an absent or inverted sleep conclusion cannot be counted as a pass', () => {
  const pack = loadSample();
  get(pack.data.assessments, 'a_2').status = 'Under 7 h 15 min';
  assert.throws(() => validate(pack), /Sleep verdict/);
  pack.data.assessments = pack.data.assessments.filter((r) => r.id !== 'a_2');
  assert.throws(() => validate(pack), /id=a_2/);
});

test('scan identity, units and both observation types must independently match the ledger', () => {
  for (const key of ['scan_id', 'unit', 'reported', 'normalized', 'date']) {
    const pack = loadSample();
    const summary = pack.data.dexa_lsc.find((r) => r.metric === 'total_body_fat_pct');
    const trend = pack.data.dexa_trend.find((r) => r.metric === summary.metric && r.date === summary.date);
    delete trend[key];
    assert.throws(() => validate(pack), /total_body_fat_pct/);
  }
});

test('reordering daily rows has no effect, duplicate dates and invalid values fail explicitly', () => {
  const pack = loadSample();
  const before = prepare(pack);
  for (const key of ['activity_daily', 'nutrition_daily', 'sleep_daily']) pack.data[key].reverse();
  assert.deepEqual(prepare(pack).data.evidence, before.data.evidence);
  pack.data.sleep_daily.push(pack.data.sleep_daily[0]);
  assert.throws(() => prepare(pack), /duplicate daily record/);
  assert.throws(() => validate(pack), /Duplicate date/);
  assert.throws(() => evidenceFor({ sleep_daily: [{ date: '2023-02-29' }] }, '2023-03-01'), /Invalid daily date/);
  assert.throws(
    () => evidenceFor({ sleep_daily: [{ date: '2023-01-01', total_min: -1 }] }, '2023-01-01'),
    /invalid observation/,
  );
});

test('stale feeds, mismatched units, duplicate IDs and inconsistent scan details fail validation', () => {
  for (const [mutate, expected] of [
    [(d) => (get(d.gates, 'satfat').as_of = '2011-12-16'), /satfat .* as_of/],
    [(d) => (get(d.gates, 'sodium').unit = 'g\/day'), /sodium .* unit/],
    [(d) => d.gates.push(get(d.gates, 'steps')), /one id=steps/],
    [(d) => (get(d.assessments, 'l_lean').latest_rep = 136.3), /lean_tissue_lbs .* assessment reported/],
    [(d) => (get(d.evidence, 'sleep_total').status = 'missed'), /sleep_total .* verdict/],
  ]) {
    const pack = prepare(loadSample());
    mutate(pack.data);
    assert.throws(() => validate(pack), expected);
  }
});

test('all 17 independent checks detect changed means and counts before recalculation', () => {
  const pack = loadSample();
  const ids = [
    'steps',
    'active_kcal',
    'walk_hr',
    'daylight',
    'exercise_min',
    'hrv',
    'lowest_hr',
    'readiness',
    'sleep_total',
    'sleep_deep',
    'sleep_rem',
    'sleep_eff',
    'kcal',
    'satfat',
    'sodium',
    'fiber',
    'alcohol',
  ];
  for (const id of ids) {
    const gate = get(pack.data.gates, id);
    gate.last28_mean += 1;
    gate.last28_n -= 1;
  }
  assert.throws(
    () => validate(pack),
    (err) => {
      const messages = err.message.split('\n');
      for (const id of ids)
        for (const field of ['last28_mean', 'last28_n']) {
          assert.ok(
            messages.some((line) => line.startsWith(id + ' ') && line.includes(field + ': expected')),
            id + ' ' + field,
          );
        }
      return true;
    },
  );
});

test('post-build reference validation rejects drift in any displayed operand or explanation', async () => {
  const { validatePrepared } = await import('../tools/reconcile.mjs');
  const original = prepare(loadSample());
  for (const [mutate, message] of [
    [(d) => delete d.evidence, /19 evidence/],
    [(d) => (get(d.evidence, 'satfat').label = 'Fiber'), /satfat .* metric label/],
    [(d) => (get(d.evidence, 'satfat').records[0].value = 1000), /satfat .* reading/],
    [(d) => (get(d.evidence, 'satfat').records[6].reason = null), /satfat .* exclusion/],
    [(d) => (get(d.evidence, 'satfat').prior = 23.6), /satfat .* prior/],
    [(d) => (get(d.gates, 'satfat').delta = -3), /satfat .* delta/],
    [(d) => (get(d.gates, 'satfat').adverse = false), /satfat .* adverse/],
    [(d) => (get(d.assessments, 'a_1').status = 'Under 25 g\/day'), /Fat finding/],
    [(d) => (d.dexa_lsc[0].beats_lsc = true), /withheld verdict/],
    [(d) => (get(d.assessments, 'l_bf').verdict = 'under the ceiling'), /assessment verdict/],
    [(d) => (get(d.fat_mix, 'm_2011-12').days = 26), /diary count/],
    [(d) => (get(d.fat_mix, 'ph_last_90_days').sfa_pct_kcal = 8.6), /calorie fraction/],
  ]) {
    const pack = structuredClone(original);
    mutate(pack.data);
    assert.throws(() => validatePrepared(pack), message);
  }
  assert.deepEqual(validatePrepared(original), allChecks);
});

test('display ties use the same rounding on cards, saved summaries and the independent reference', () => {
  const { pack, period } = complete();
  period.forEach((r, i) => (r.satfat_g = i < 14 ? 24.9 : 25));
  const result = prepare(pack);
  const fat = get(result.data.evidence, 'satfat');
  assert.equal(fat.mean, 24.95);
  assert.equal(fat.status, 'met');
  for (const row of [
    get(result.data.gates, 'satfat').last28_mean,
    get(result.data.assessments, 'm_sfa').l4w,
    get(result.data.nutrient_sources, 'sum_l4w').sfa_g,
  ])
    assert.equal(row, 25);
  assert.deepEqual(validate(result), allChecks);
});

test('the disputed measurements never produce a verdict, including after a refresh', () => {
  const { data: d } = prepare(loadSample());
  const disputed = d.dexa_lsc.filter((r) => r.disputed);
  assert.equal(disputed.length, 7);
  assert.ok(disputed.every((r) => r.beats_lsc === null));
  assert.equal(get(d.cohort, 'bf').you, null);
  assert.equal(d.assessments.filter((r) => r.disputed && r.verdict === 'Withheld').length, 5);
  assert.equal(get(d.cohort, 'steps').you, 7604);
  assert.equal(get(d.cohort, 'hrv').you, 52.74);
  assert.equal(get(d.cohort, 'sleep').you, 7.12);
});

test('a logged day with no fat reading cannot become zero or share unmatched calories', () => {
  const { pack, period } = complete();
  period[16].satfat_g = null;
  period[17].kcal = null;
  const result = prepare(pack);
  const fat = get(result.data.evidence, 'satfat');
  assert.equal(fat.mean, 24);
  assert.equal(fat.included, 27);
  assert.equal(get(result.data.fat_mix, 'm_2011-12').sfa_pct_kcal, null);
  assert.equal(get(result.data.nutrient_sources, 'sum_l4w').sfa_pct_kcal, null);
  assert.deepEqual(validate(result), allChecks);
});
