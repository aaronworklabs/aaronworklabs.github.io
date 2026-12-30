// Independent reference for the public case. Keep this implementation separate
// from production reducers. It reads raw observations, never production helpers.
const dayMs = 86400000;
const sources = {
  weight_daily: [['weight', 'weight_lb', 1, 'm_weight']],
  activity_daily: [
    ['steps', 'steps', 0, 'm_steps'],
    ['active_kcal', 'active_kcal', 0],
    ['walk_hr', 'walk_hr', 1, 'm_rhr'],
    ['daylight', 'daylight_min', 1],
    ['exercise_min', 'exercise_min', 1],
  ],
  sleep_daily: [
    ['hrv', 'hrv_oura_ms', 1, 'm_hrv'],
    ['lowest_hr', 'lowest_hr', 1, 'm_lhr'],
    ['readiness', 'readiness', 1, 'm_ready'],
    ['sleep_total', 'total_min', 1, 'm_sleep'],
    ['sleep_deep', 'deep_min', 1],
    ['sleep_rem', 'rem_min', 1],
    ['sleep_eff', 'efficiency_pct', 1],
  ],
  nutrition_daily: [
    ['kcal', 'kcal', 0, 'm_kcal'],
    ['satfat', 'satfat_g', 1, 'm_sfa'],
    ['sodium', 'sodium_mg', 0, 'm_sodium'],
    ['fiber', 'fiber_g', 1, 'm_fiber'],
    ['alcohol', 'alcohol_g', 1],
    ['protein_kg', 'protein_g_kg', 2, 'm_protein'],
  ],
};
const labels = {
  steps: 'Steps',
  active_kcal: 'Active energy',
  exercise_min: 'Exercise',
  walk_hr: 'Walking heart rate',
  daylight: 'Daylight',
  hrv: 'HRV',
  lowest_hr: 'Lowest heart rate',
  sleep_total: 'Sleep duration',
  sleep_deep: 'Deep sleep',
  sleep_rem: 'REM sleep',
  sleep_eff: 'Sleep efficiency',
  readiness: 'Readiness',
  kcal: 'Energy',
  satfat: 'Saturated fat',
  fiber: 'Fiber',
  sodium: 'Sodium',
  alcohol: 'Alcohol',
  protein_kg: 'Protein',
  weight: 'Morning weight',
};
const units = {
  weight: 'lb',
  steps: 'steps/day',
  active_kcal: 'kcal/day',
  exercise_min: 'min/day',
  walk_hr: 'bpm',
  daylight: 'min/day',
  hrv: 'ms',
  lowest_hr: 'bpm',
  readiness: 'points',
  sleep_total: 'min',
  sleep_deep: 'min',
  sleep_rem: 'min',
  sleep_eff: '%',
  kcal: 'kcal/day',
  satfat: 'g/day',
  sodium: 'mg/day',
  fiber: 'g/day',
  alcohol: 'g/day',
  protein_kg: 'g/kg/day',
};
const assessments = {
  total_body_fat_pct: 'l_bf',
  lean_tissue_lbs: 'l_lean',
  trunk_lean_lbs: 'l_trunk',
  legs_lean_lbs: 'l_legs',
  arms_lean_lbs: 'l_arms',
};
const scanUnits = {
  total_body_fat_pct: '%',
  fat_tissue_lbs: 'lb',
  lean_tissue_lbs: 'lb',
  total_mass_lbs: 'lb',
  trunk_lean_lbs: 'lb',
  legs_lean_lbs: 'lb',
  arms_lean_lbs: 'lb',
};

function only(rows, key, value) {
  const hits = rows?.filter((r) => r[key] === value);
  if (hits?.length !== 1) throw Error('Expected one ' + key + '=' + value + ', got ' + (hits?.length ?? 0));
  return hits[0];
}

function stamp(date) {
  const t = Date.parse(date);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== date)
    throw Error('Invalid calendar date ' + date);
  return t;
}

function readMean(rows, field, end, food, days = 28) {
  const readings = rows.filter((r) => {
    const age = (stamp(end) - stamp(r.date)) / dayMs;
    return age >= 0 && age < days && (!food || r.logged === true) && r[field] != null;
  });
  if (!readings.length || readings.some((r) => !Number.isFinite(r[field])))
    throw Error('Missing or invalid ' + field + ' through ' + end);
  // Fixture inputs have at most six decimals. Sum independently in millionths.
  const total = readings.reduce((s, r) => s + Math.round(r[field] * 1e6), 0) / 1e6;
  return { count: readings.length, total, mean: total / readings.length };
}

// The authored fixture predates the evidence array. It is mandatory after preparation.
export function validatePrepared(pack) {
  if (!Array.isArray(pack.data.evidence) || pack.data.evidence.length !== 19)
    throw Error('Expected all 19 evidence rows');
  return validate(pack);
}
export function validate({ data: d }) {
  const errors = [];
  let comparisons = 0;
  const same = (label, actual, expected) => {
    if (actual !== expected) errors.push(label + ': expected ' + expected + ', observed ' + actual);
  };
  const check = (...args) => {
    comparisons++;
    same(...args);
  };
  const end = only(d.assessments, 'id', 'build').refreshed;
  const start = new Date(stamp(end) - 27 * dayMs).toISOString().slice(0, 10);
  const window = start + ' through ' + end;
  const values = {};
  const rounded = (x, n) => (x == null ? null : (Math.sign(x) * Math.round(Number(Math.abs(x) + 'e' + n))) / 10 ** n);
  const before = (days) => new Date(stamp(end) - days * dayMs).toISOString().slice(0, 10);
  const near = (label, actual, expected) => {
    if (expected === null) return same(label, actual, null);
    if (!Number.isFinite(actual) || Math.abs(actual - expected) > 1e-8)
      errors.push(label + ': expected ' + expected + ', observed ' + actual);
  };
  for (const [source, defs] of Object.entries(sources)) {
    const rows = d[source];
    if (!Array.isArray(rows)) throw Error('Missing ' + source);
    if (new Set(rows.map((r) => r.date)).size !== rows.length) throw Error('Duplicate date in ' + source);
    for (const [id, field, places, assessment] of defs) {
      const calc = readMean(rows, field, end, source === 'nutrition_daily');
      values[id] = calc;
      const label = id + ' ' + window;
      const prior = readMean(rows, field, before(28), source === 'nutrition_daily', 90);
      const priorMean = prior.count >= 63 ? prior.mean : null;
      const change = priorMean === null || calc.count < 20 ? null : calc.mean - priorMean;
      if (id !== 'protein_kg') {
        const gate = only(d.gates, 'id', id);
        same(label + ' as_of', gate.as_of, end);
        same(label + ' unit', gate.unit, units[id]);
        const compare = id === 'weight' ? same : check;
        compare(label + ' last28_mean', gate.last28_mean, rounded(calc.mean, places));
        compare(label + ' last28_n', gate.last28_n, calc.count);
        same(label + ' prior90', gate.prior90_mean, rounded(priorMean, places));
        same(label + ' delta', gate.delta, rounded(change, places));
        same(label + ' stale', gate.stale, false);
        if (!Number.isFinite(gate.gate) || gate.gate < 0) errors.push(label + ' missing noise threshold');
        const crossed = change !== null && Math.abs(change) > gate.gate;
        const adverse =
          crossed && !['weight', 'kcal'].includes(id)
            ? ['satfat', 'alcohol', 'lowest_hr', 'walk_hr', 'sodium'].includes(id)
              ? change > 0
              : change < 0
            : null;
        same(label + ' adverse', gate.adverse, adverse);
        same(
          label + ' change status',
          gate.status,
          change === null ? 'insufficient' : crossed ? 'crossed' : 'no change',
        );
      }
      if (assessment) {
        const summary = only(d.assessments, 'id', assessment);
        same(
          label + ' ' + assessment + '.l4w',
          summary.l4w,
          rounded(calc.mean, ['steps', 'kcal'].includes(id) ? 1 : places),
        );
        same(label + ' ' + assessment + '.n_l4w', summary.n_l4w, calc.count);
      }
      if (d.evidence) {
        const row = only(d.evidence, 'id', id);
        same(label + ' unit', row.unit, units[id]);
        same(label + ' metric label', row.label, labels[id]);
        same(label + ' source', row.source, source);
        same(label + ' field', row.field, field);
        same(label + ' precision', row.precision, places);
        same(label + ' days', row.days, 28);
        same(label + ' prior days', row.priorDays, 90);
        same(label + ' prior start', row.priorStart, before(117));
        same(label + ' prior end', row.priorEnd, before(28));
        same(label + ' prior count', row.priorIncluded, prior.count);
        near(label + ' prior total', row.priorTotal, prior.total);
        near(label + ' prior', row.prior, priorMean);
        near(label + ' delta', row.delta, change);
        same(label + ' records', row.records?.length, 28);
        for (let i = 0; i < 28; i++) {
          const date = before(27 - i);
          const raw = rows.find((r) => r.date === date);
          const value = raw?.[field] ?? null;
          const reason = !raw
            ? 'Missing day'
            : source === 'nutrition_daily' && raw.logged !== true
              ? 'Incomplete log'
              : value == null
                ? 'No reading'
                : null;
          const point = row.records?.[i];
          same(label + ' record ' + i, point?.date, date);
          same(label + ' reading ' + date, point?.value, value);
          same(label + ' exclusion ' + date, point?.reason, reason);
        }
        same(label + ' included', row.included, calc.count);
        same(label + ' excluded', row.excluded, 28 - calc.count);
        if (!Number.isFinite(row.total) || Math.abs(calc.total - row.total) > 1e-8)
          errors.push(label + ' evidence total: expected ' + calc.total + ', observed ' + row.total);
        same(label + ' start', row.start, start);
        same(label + ' end', row.end, end);
        if (!Number.isFinite(row.mean) || Math.abs(calc.mean - row.mean) > 1e-9)
          errors.push(label + ' evidence mean: expected ' + calc.mean + ', observed ' + row.mean);
      }
    }
  }
  const sum = only(d.nutrient_sources, 'id', 'sum_l4w');
  same('Food window start', sum.start, start);
  same('Food window end', sum.end, end);
  for (const [field, id, n] of [
    ['sfa_g', 'satfat', 1],
    ['sodium_mg', 'sodium', 0],
    ['fiber_g', 'fiber', 1],
    ['protein_g_kg', 'protein_kg', 2],
  ]) {
    check('sum_l4w.' + field + ' ' + window, sum[field], rounded(values[id].mean, n));
  }
  check('sum_l4w.days ' + window, sum.days, values.satfat.count);

  const fullLogs = d.nutrition_daily.filter((r) => r.logged === true && r.date <= end);
  for (const row of d.fat_mix.filter((r) => r.kind === 'month' || r.id === 'ph_last_90_days')) {
    const logs = fullLogs.filter((r) =>
      row.kind === 'month' ? r.date.slice(0, 7) === row.period : r.date >= before(89),
    );
    const fatRows = logs.filter((r) => Number.isFinite(r.satfat_g));
    const fat = fatRows.reduce((n, r) => n + Math.round(1e6 * r.satfat_g), 0) / 1e6;
    const kcal = logs.reduce((n, r) => n + (r.kcal ?? 0), 0);
    const paired = logs.every((r) => Number.isFinite(r.satfat_g) === Number.isFinite(r.kcal));
    same(row.id + ' diary count', row.days, fatRows.length);
    same(row.id + ' saturated fat', row.sfa_g, fatRows.length ? rounded(fat / fatRows.length, 1) : null);
    same(row.id + ' calorie fraction', row.sfa_pct_kcal, paired && kcal > 0 ? rounded((900 * fat) / kcal, 1) : null);
  }
  const rolling90 = (rows, field) => readMean(rows, field, end, false, 90).mean;
  for (const [id, expected] of [
    ['steps', rounded(rolling90(d.activity_daily, 'steps'), 0)],
    ['sleep', rounded(rolling90(d.sleep_daily, 'total_min') / 60, 2)],
    ['hrv', rounded(rolling90(d.sleep_daily, 'hrv_oura_ms'), 2)],
  ]) {
    same(id + ' 90-day cohort', only(d.cohort, 'id', id).you, expected);
  }
  for (const item of d.assessments.filter((r) => r.kind === 'source')) {
    const feed = only(d.freshness, 'source', item.label);
    same(item.label + ' source date', item.as_of, feed.as_of);
    same(item.label + ' age at refresh', item.age_days, (stamp(end) - stamp(feed.as_of)) / dayMs);
  }
  if (d.evidence) {
    for (const [habit, metric] of Object.entries({
      fd_satfat: 'satfat',
      fd_protein: 'protein_kg',
      fd_fiber: 'fiber',
      sl_total: 'sleep_total',
      ac_steps: 'steps',
      sl_hrv: 'hrv',
    })) {
      const entry = only(d.protocol_library, 'id', habit);
      same(habit + ' metric', entry.metric, metric);
      near(habit + ' value', entry.kpi_value, values[metric].mean);
      same(habit + ' unit', entry.kpi_unit, units[metric]);
    }
  }
  const dates = d.dexa_scans.map((r) => r.date).sort();
  const latest = dates.at(-1);
  if (new Set(dates).size !== dates.length || new Set(d.dexa_scans.map((r) => r.scan_id)).size !== dates.length)
    throw Error('Duplicate scan date or ID');
  for (const record of d.dexa_scans) {
    stamp(record.date);
    same(
      'Lean normalized ' + record.date,
      record.lean_tissue_lbs_normalized,
      record.observations?.lean_tissue_lbs?.normalized,
    );
    if (record.date === latest) continue;
    const points = d.dexa_trend.filter((r) => r.date === record.date);
    for (const [key, unit] of Object.entries(scanUnits)) {
      const point = only(points, 'metric', key);
      const expected = record.observations[key];
      const label = record.date + ' ' + key;
      same(label + ' scan', point.scan_id, record.scan_id);
      same(label + ' unit', point.unit, unit);
      same(label + ' canonical unit', expected.unit, unit);
      same(label + ' reported', point.reported, expected.reported);
      same(label + ' normalized', point.normalized, expected.normalized);
    }
  }
  same('Scan point count', d.dexa_trend.length, dates.length * Object.keys(scanUnits).length);
  const scan = only(d.dexa_scans, 'date', latest);
  if (!scan.scan_id || !scan.observations || only(d.dexa_scans, 'scan_id', scan.scan_id) !== scan)
    throw Error('Missing canonical scan for ' + latest);
  for (const [metric, unit] of Object.entries(scanUnits)) {
    const label = metric + ' ' + latest + ' ' + unit;
    const obs = scan.observations[metric];
    if (!Number.isFinite(obs?.reported) || !Number.isFinite(obs?.normalized) || obs.unit !== unit)
      throw Error('Invalid reference ' + label);
    const summary = only(d.dexa_lsc, 'metric', metric);
    const point = only(
      d.dexa_trend.filter((r) => r.date === latest),
      'metric',
      metric,
    );
    for (const r of [summary, point]) {
      same(label + ' date', r.date, latest);
      same(label + ' scan', r.scan_id, scan.scan_id);
      same(label + ' unit', r.unit, unit);
      same(label + ' normalized', r.normalized, obs.normalized);
      same(label + ' reported', r.reported, obs.reported);
    }
    const disputed = Object.hasOwn(scan.replaced_trend_readings ?? {}, metric);
    same(label + ' unresolved source conflict', disputed, true);
    if (disputed) {
      same(label + ' withheld verdict', summary.beats_lsc, null);
      same(label + ' summary conflict', summary.disputed, true);
      same(label + ' trend conflict', point.disputed, true);
      if (
        !Number.isFinite(scan.replaced_trend_readings[metric]) ||
        scan.replaced_trend_readings[metric] === summary.reported
      )
        errors.push(label + ' missing original disputed value');
    }
    check(label + ' summary vs trend', summary.reported, point.reported);
    const previous = only(d.dexa_scans, 'date', dates.at(-2));
    same(label + ' previous date', summary.prev_date, previous.date);
    const old = previous.observations[metric];
    same(label + ' reported change', summary.delta_reported, rounded(obs.reported - old.reported, 4));
    same(label + ' normalized change', summary.delta_normalized, rounded(obs.normalized - old.normalized, 4));
    if (assessments[metric]) {
      const detail = only(d.assessments, 'id', assessments[metric]);
      if (disputed) {
        same(label + ' assessment verdict', detail.verdict, 'Withheld');
        same(label + ' assessment conflict', detail.disputed, true);
      }
      same(label + ' assessment date', detail.latest_date, latest);
      same(label + ' assessment reported', detail.latest_rep, obs.reported);
      same(label + ' assessment normalized', detail.latest_norm, obs.normalized);
      same(label + ' fitted trend', detail.trend_now, rounded(point.trend, 1));
    }
  }
  const fat = values.satfat;
  same(
    'Fat finding ' + window,
    only(d.assessments, 'id', 'a_1').status,
    fat.count < 20 ? 'Insufficient coverage' : fat.mean < 25 ? 'Under 25 g/day' : 'At or above 25 g/day',
  );
  const sleep = values.sleep_total;
  const sleepStatus =
    sleep.count < 20 ? 'Insufficient coverage' : sleep.mean >= 435 ? 'At least 7 h 15 min' : 'Under 7 h 15 min';
  check('Sleep verdict ' + window, only(d.assessments, 'id', 'a_2').status, sleepStatus);
  const goals = {
    satfat: ['g_1', 25],
    protein_kg: ['g_0', 1.6],
    fiber: ['g_2', 28],
    sodium: ['g_3', 2300],
    sleep_total: [null, 435],
    steps: [null, 8000],
  };
  for (const [id, [goal, target]] of Object.entries(goals)) {
    const lower = id === 'sodium' || id === 'satfat';
    const { count, mean } = values[id];
    const met = lower ? mean < target : mean >= target;
    const label = id + ' ' + window;
    if (goal)
      same(label + ' goal', only(d.assessments, 'id', goal).status, count < 20 ? 'unknown' : met ? 'ok' : 'off');
    if (d.evidence) {
      const evidence = only(d.evidence, 'id', id);
      same(label + ' threshold', evidence.threshold, target);
      same(label + ' operator', evidence.op, lower ? '<' : '>=');
      same(label + ' verdict', evidence.status, count < 20 ? 'insufficient' : met ? 'met' : 'missed');
    }
  }
  for (const row of d.evidence ?? [])
    if (!Object.hasOwn(goals, row.id)) {
      same(row.id + ' unexpected threshold', row.threshold, null);
      same(row.id + ' observed state', row.status, values[row.id].count < 20 ? 'insufficient' : 'observed');
    }
  same('Comparison count', comparisons, 47);
  if (errors.length) throw Error('Reconciliation failed\n' + errors.join('\n'));
  return { passed: comparisons, total: 47 };
}
