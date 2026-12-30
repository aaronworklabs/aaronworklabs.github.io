// Daily observations have already been assigned to local calendar dates by their provider.
// UTC arithmetic here operates on those *dates*, never on device timestamps.
const DAY = 86400000;
const day = (iso) => {
  const t = Date.parse(iso + 'T00:00:00Z');
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== iso)
    throw new Error('Invalid daily date: ' + iso);
  return t;
};
export const back = (iso, n) => new Date(day(iso) - DAY * n).toISOString().slice(0, 10);

// Each definition specifies its input column, display unit, output precision and,
// where available, a separate row of the Overview outcomes table.
const definitions = {
  activity_daily: [
    ['steps', 'steps', 'Steps', 'steps/day', 0, 'm_steps'],
    ['active_kcal', 'active_kcal', 'Active energy', 'kcal/day', 0],
    ['exercise_min', 'exercise_min', 'Exercise', 'min/day', 1],
    ['walk_hr', 'walk_hr', 'Walking heart rate', 'bpm', 1, 'm_rhr'],
    ['daylight', 'daylight_min', 'Daylight', 'min/day', 1],
  ],
  sleep_daily: [
    ['hrv', 'hrv_oura_ms', 'HRV', 'ms', 1, 'm_hrv'],
    ['lowest_hr', 'lowest_hr', 'Lowest heart rate', 'bpm', 1, 'm_lhr'],
    ['sleep_total', 'total_min', 'Sleep duration', 'min', 1, 'm_sleep'],
    ['sleep_deep', 'deep_min', 'Deep sleep', 'min', 1],
    ['sleep_rem', 'rem_min', 'REM sleep', 'min', 1],
    ['sleep_eff', 'efficiency_pct', 'Sleep efficiency', '%', 1],
    ['readiness', 'readiness', 'Readiness', 'points', 1, 'm_ready'],
  ],
  nutrition_daily: [
    ['kcal', 'kcal', 'Energy', 'kcal/day', 0, 'm_kcal'],
    ['satfat', 'satfat_g', 'Saturated fat', 'g/day', 1, 'm_sfa'],
    ['fiber', 'fiber_g', 'Fiber', 'g/day', 1, 'm_fiber'],
    ['sodium', 'sodium_mg', 'Sodium', 'mg/day', 0, 'm_sodium'],
    ['alcohol', 'alcohol_g', 'Alcohol', 'g/day', 1],
    ['protein_kg', 'protein_g_kg', 'Protein', 'g/kg/day', 2, 'm_protein'],
  ],
  weight_daily: [['weight', 'weight_lb', 'Morning weight', 'lb', 1, 'm_weight']],
};

export function index(rows, source) {
  const byDate = new Map();
  for (const row of rows) {
    day(row.date);
    if (byDate.has(row.date)) throw Error(source + ': duplicate daily record on ' + row.date);
    byDate.set(row.date, row);
  }
  return byDate;
}

export function aggregate(rows, source, field, end, days) {
  const records = [];
  let included = 0,
    total = 0,
    carry = 0;
  for (let i = days - 1; i >= 0; i--) {
    const date = back(end, i);
    const row = rows.get(date);
    const value = row?.[field] ?? null;
    const reason = !row
      ? 'Missing day'
      : source === 'nutrition_daily' && row.logged !== true
        ? 'Incomplete log'
        : value === null
          ? 'No reading'
          : null;
    records.push({ date, value, reason });
    if (reason) continue;
    if (!Number.isFinite(value) || value < 0) throw Error(source + '.' + field + ': invalid observation on ' + date);
    // Sum in date order with compensation. Round once at presentation time only.
    const add = value - carry;
    const next = total + add;
    carry = next - total - add;
    total = next;
    included++;
  }
  return {
    start: records[0].date,
    end,
    days,
    included,
    excluded: days - included,
    total,
    mean: included ? total / included : null,
    records,
  };
}

// Only write a verdict when at least 70% of the period was observed. A goal is
// opt-in: the public example's preferences do not apply to other profiles.
export function evidenceFor(data, asOf, goals = {}) {
  day(asOf);
  const evidence = [];
  for (const [source, specs] of Object.entries(definitions)) {
    const input = data[source];
    if (!input?.length) continue;
    const rows = index(input, source);
    for (const [id, field, label, unit, precision, assessment] of specs) {
      if (!input.some((row) => Object.hasOwn(row, field))) continue;
      const current = aggregate(rows, source, field, asOf, 28);
      const before = aggregate(rows, source, field, back(asOf, 28), 90);
      const threshold = goals[id] ?? null;
      if (threshold !== null && !Number.isFinite(threshold)) throw Error('Invalid target for ' + id);
      const op = threshold == null ? null : ['satfat', 'sodium'].includes(id) ? '<' : '>=';
      const met = op === '<' ? current.mean < threshold : current.mean >= threshold;
      const status = current.included < 20 ? 'insufficient' : op == null ? 'observed' : met ? 'met' : 'missed';
      const prior = before.included >= 63 ? before.mean : null;
      evidence.push({
        id,
        label,
        source,
        field,
        unit,
        precision,
        assessment: assessment ?? null,
        ...current,
        threshold,
        op,
        status,
        prior,
        priorIncluded: before.included,
        priorDays: 90,
        priorStart: before.start,
        priorEnd: before.end,
        priorTotal: before.total,
        delta: prior === null || current.included < 20 ? null : current.mean - prior,
      });
    }
  }
  return evidence;
}
