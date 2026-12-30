import { back, index, aggregate, evidenceFor } from '../site/js/lib/observations.js';
export { evidenceFor };
const round = (v, d = 1) =>
  v == null ? null : Number(v.toLocaleString('en-US', { maximumFractionDigits: d, useGrouping: false }));
const find = (rows, id) => rows.find((r) => r.id === id);

const down = new Set(['lowest_hr', 'walk_hr', 'satfat', 'sodium', 'alcohol']);
function updateSummaries(data) {
  for (const e of data.evidence) {
    const gate = find(data.gates, e.id);
    if (gate) {
      const sufficient = e.delta !== null && !gate.stale;
      const crossed = sufficient && Math.abs(e.delta) > gate.gate;
      Object.assign(gate, {
        as_of: e.end,
        last28_mean: round(e.mean, e.precision),
        last28_n: e.included,
        prior90_mean: round(e.prior, e.precision),
        delta: round(e.delta, e.precision),
        status: !sufficient ? 'insufficient' : crossed ? 'crossed' : 'no change',
        adverse: !crossed || ['weight', 'kcal'].includes(e.id) ? null : down.has(e.id) ? e.delta > 0 : e.delta < 0,
      });
    }
    if (!e.assessment) continue;
    const outcome = find(data.assessments, e.assessment);
    const rows = index(data[e.source], e.source);
    const prior12 = aggregate(rows, e.source, e.field, back(e.end, 28), 84);
    const year = aggregate(rows, e.source, e.field, back(e.end, 365), 28);
    const prec = e.id === 'steps' || e.id === 'kcal' ? 1 : e.precision;
    const delta = e.mean !== null && year.mean !== null ? e.mean - year.mean : null;
    const better = down.has(e.id) ? delta < 0 : delta > 0;
    const enough = e.included >= 20 && year.included >= 20;
    Object.assign(outcome, {
      note: e.source === 'sleep_daily' ? 'observed nights' : outcome.note,
      l4w: round(e.mean, prec),
      n_l4w: e.included,
      p12w: round(prior12.mean, prec),
      n_p12w: prior12.included,
      y1: round(year.mean, prec),
      n_y1: year.included,
      chg_y1: round(delta, prec),
      chg_p12w: e.mean !== null && prior12.mean !== null ? round(e.mean - prior12.mean, prec) : null,
      vs_y1:
        !enough || ['kcal', 'weight'].includes(e.id)
          ? 'no data'
          : Math.abs(delta) <= outcome.gate
            ? 'same'
            : better
              ? 'better'
              : 'worse',
    });
  }
}

function calorieShare(fat, energy) {
  if (energy.total <= 0 || fat.included !== energy.included) return null;
  const eligible = new Set(energy.records.filter((r) => !r.reason).map((r) => r.date));
  if (fat.records.some((r) => !r.reason && !eligible.has(r.date))) return null;
  return round((900 * fat.total) / energy.total);
}
function foodSummary(data, end) {
  const rows = index(data.nutrition_daily, 'nutrition_daily');
  for (const [id, offset, n] of [
    ['sum_l4w', 0, 28],
    ['sum_p12w', 28, 84],
    ['sum_y1', 365, 28],
  ]) {
    const calc = (key) =>
      id === 'sum_l4w'
        ? find(data.evidence, key)
        : aggregate(rows, 'nutrition_daily', find(data.evidence, key).field, back(end, offset), n);
    const fat = calc('satfat');
    const kcal = calc('kcal');
    const sorted = fat.records
      .filter((r) => !r.reason)
      .map((r) => r.value)
      .sort((a, b) => a - b);
    const m = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
    const sum = find(data.nutrient_sources, id);
    Object.assign(sum, {
      start: fat.start,
      end: fat.end,
      days: fat.included,
      sfa_g: round(fat.mean),
      sfa_pct_kcal: calorieShare(fat, kcal),
      sfa_median: sorted.length ? round(median) : null,
      days_50p: sorted.filter((v) => v >= 50).length,
      sodium_mg: round(calc('sodium').mean, 0),
      fiber_g: round(calc('fiber').mean),
      protein_g_kg: round(calc('protein_kg').mean, 2),
      // Absolute protein is not recorded per day. Never infer it from a different window.
      protein_g: id === 'sum_l4w' ? find(data.gates, 'protein').last28_mean : null,
    });
  }
}

// Historical component estimates lack item-level records. Rebuild only what
// can be identified from the diary and leave the other components illustrative.
function fatPeriods(data, end) {
  const logs = data.nutrition_daily.filter((r) => r.logged === true && r.date <= end);
  for (const row of data.fat_mix) {
    let set;
    if (row.kind === 'month') set = logs.filter((r) => r.date.startsWith(row.period + '-'));
    else if (row.id === 'ph_last_90_days') set = logs.filter((r) => r.date >= back(end, 89));
    else if (['ph_mfp', 'ph_cronometer'].includes(row.id))
      set = logs.filter((r) => r.source === (row.id === 'ph_mfp' ? 'MFP' : 'Cronometer'));
    else continue;
    const endDate = set
      .map((r) => r.date)
      .sort()
      .at(-1);
    if (!endDate) throw Error('Missing period ' + row.id);
    const indexByDate = index(set, 'nutrition_daily');
    const first = set.map((r) => r.date).sort()[0];
    const days = 1 + (Date.parse(endDate) - Date.parse(first)) / 86400000;
    const sum = (field) => aggregate(indexByDate, 'nutrition_daily', field, endDate, days);
    const fat = sum('satfat_g'),
      energy = sum('kcal');
    row.days = fat.included;
    row.sfa_g = round(fat.mean);
    row.sfa_pct_kcal = calorieShare(fat, energy);
    if (row.kind === 'month') {
      row.fat_g = row.sfa_g == null ? null : round(row.sfa_g + row.mufa_g + row.pufa_g + row.unsplit_g);
      row.split_pct = row.fat_g ? round((1 - row.unsplit_g / row.fat_g) * 100, 0) : null;
      delete row.o6_days;
    }
  }
}
function assessments(d) {
  const goal = (id, metric, target) => {
    const e = find(d.evidence, metric);
    Object.assign(find(d.assessments, id), {
      target,
      status: e.status === 'met' ? 'ok' : e.status === 'missed' ? 'off' : 'unknown',
    });
    return e;
  };
  const fat = goal('g_1', 'satfat', 'under 25 g');
  goal('g_0', 'protein_kg', 'at least 1.6 g/kg');
  goal('g_2', 'fiber', 'at least 28 g');
  goal('g_3', 'sodium', 'under 2,300 mg');
  const sleep = find(d.evidence, 'sleep_total');
  for (const [id, e, title, good, bad] of [
    ['a_1', fat, 'Saturated fat', 'Under 25 g/day', 'At or above 25 g/day'],
    ['a_2', sleep, 'Sleep duration', 'At least 7 h 15 min', 'Under 7 h 15 min'],
  ]) {
    const r = find(d.assessments, id);
    const status = e.status === 'met' ? good : e.status === 'missed' ? bad : 'Insufficient coverage';
    const tone = e.status === 'met' ? 'ok' : e.status === 'missed' ? 'warn' : 'neutral';
    Object.assign(r, {
      title,
      status,
      tone,
      why: e.included + ' of 28 days observed.',
      action: e.status === 'missed' ? 'Review the daily observations.' : 'Review at the next refresh.',
      measure: id === 'a_1' ? '28-day average under 25 g/day.' : '28-day average at least 435 minutes.',
      evidence: 'Daily observations',
      time_cost: null,
    });
    for (const key of ['rank', 'score', 'g', 'h', 'e', 'r', 'f']) delete r[key];
  }
  find(d.assessments, 'q_healthier').text = 'Current targets are compared with observed days only.';
  find(d.assessments, 'q_healthier').verdict = 'See measures';
  find(d.assessments, 'q_best').items = 'Review coverage | Compare the latest 28 days with the previous 90';
  find(d.assessments, 'w_0').text = 'Protein: [[assessments.l4w|id=m_protein|2]] g/kg a day.';
  const brief = d.brief.find((r) => r.rank === 1);
  if (brief)
    Object.assign(brief, {
      kind: fat.status === 'missed' ? 'off_track' : 'info',
      action: 'Review included days against the example target.',
    });
}

// A scan date is unique in this fictional history. The reviewable scan ledger
// contains distinct reported observations and normalized values. Model fits
// stay separate and are never used to reconstruct a measured point.
export function reconcileScans(data) {
  const scans = index(data.dexa_scans, 'dexa_scans');
  const disputed = (r) => Object.hasOwn(scans.get(r.date)?.replaced_trend_readings ?? {}, r.metric);
  for (const r of data.dexa_trend) {
    const obs = scans.get(r.date)?.observations?.[r.metric];
    if (!obs || obs.unit !== r.unit) throw Error('Missing or ambiguous scan ' + r.metric + ' on ' + r.date);
    Object.assign(r, {
      scan_id: scans.get(r.date).scan_id,
      reported: obs.reported,
      normalized: obs.normalized,
      disputed: disputed(r),
    });
  }
  const lean = {
    l_lean: 'lean_tissue_lbs',
    l_bf: 'total_body_fat_pct',
    l_arms: 'arms_lean_lbs',
    l_legs: 'legs_lean_lbs',
    l_trunk: 'trunk_lean_lbs',
  };
  for (const r of data.dexa_lsc) {
    const obs = scans.get(r.date)?.observations?.[r.metric];
    const prev = scans.get(r.prev_date)?.observations?.[r.metric];
    if (!obs || !prev || r.unit !== obs.unit || r.unit !== prev.unit) throw Error('Incompatible scans: ' + r.metric);
    const norm = obs.normalized !== null && prev.normalized !== null;
    const delta = round(obs.reported - prev.reported, 4);
    const diff = norm ? round(obs.normalized - prev.normalized, 4) : null;
    Object.assign(r, {
      ...obs,
      scan_id: scans.get(r.date).scan_id,
      delta_reported: delta,
      delta_normalized: diff,
      disputed: disputed(r),
      beats_lsc: disputed(r) ? null : Math.abs(norm ? diff : delta) > r.lsc_gate,
    });
  }
  for (const [id, metric] of Object.entries(lean)) {
    const r = find(data.assessments, id);
    const values = data.dexa_trend.filter((p) => p.metric === metric).sort((a, b) => a.date.localeCompare(b.date));
    const best = (field) => values.reduce((a, b) => (a[field] >= b[field] ? a : b));
    const latest = values.at(-1);
    Object.assign(r, {
      latest_rep: latest.reported,
      latest_norm: latest.normalized,
      latest_date: latest.date,
      best_norm: round(best('normalized').normalized),
      best_norm_date: best('normalized').date,
      best_rep: best('reported').reported,
      best_rep_date: best('reported').date,
      best_norm_scanner: 'A',
      best_rep_scanner: 'A',
      trend_now: round(latest.trend),
      disputed: latest.disputed,
    });
    if (latest.disputed) r.verdict = 'Withheld';
  }
  for (const [id, metric, scale, digits, unit] of [
    ['steps', 'steps', 1, 0, ''],
    ['sleep', 'sleep_total', 60, 2, ' h'],
    ['hrv', 'hrv', 1, 2, ' ms'],
  ]) {
    const e = find(data.evidence, metric);
    const sample = aggregate(index(data[e.source], e.source), e.source, e.field, e.end, 90);
    const val = round(sample.mean / scale, digits);
    Object.assign(find(data.cohort, id), {
      you: val,
      you_text: val + unit,
      you_note: 'Trailing 90 days · ' + sample.included + ' observed',
      read: null,
      tone: 'neutral',
    });
  }
  Object.assign(find(data.cohort, 'rhr'), { you_note: 'Illustrative monthly estimate', read: null, tone: 'neutral' });
  const bf = find(data.assessments, 'l_bf');
  Object.assign(
    find(data.cohort, 'bf'),
    bf.disputed
      ? { you: null, you_text: 'Withheld', tone: 'neutral', read: 'Conflicting reports', disputed: true }
      : { you: bf.latest_rep, you_text: bf.latest_rep + '%', disputed: false },
  );
}

export function prepare(input) {
  const pack = structuredClone(input);
  const data = pack.data;
  const end = find(data.assessments, 'build').refreshed;
  // Example thresholds apply only to the locked, fictional case.
  data.evidence = evidenceFor(data, end, {
    satfat: 25,
    sleep_total: 435,
    steps: 8000,
    fiber: 28,
    protein_kg: 1.6,
    sodium: 2300,
  });
  const linked = {
    fd_satfat: 'satfat',
    fd_protein: 'protein_kg',
    fd_fiber: 'fiber',
    sl_total: 'sleep_total',
    ac_steps: 'steps',
    sl_hrv: 'hrv',
  };
  for (const habit of data.protocol_library) {
    const metric = linked[habit.id];
    if (!metric) continue;
    const e = find(data.evidence, metric);
    Object.assign(habit, {
      metric,
      title: e.label,
      kpi_value: e.mean,
      kpi_unit: e.unit,
      kpi_target: e.threshold,
      kpi_target_hi: null,
      kpi_dir: e.op,
      kpi_dec: e.precision,
      kpi_prev: null,
      kpi_state: e.status,
      linked: null,
    });
  }
  updateSummaries(data);
  foodSummary(data, end);
  fatPeriods(data, end);
  for (const item of data.assessments.filter((a) => a.kind === 'source')) {
    const feed = data.freshness.find((f) => f.source === item.label);
    const age = (Date.parse(end) - Date.parse(feed.as_of)) / 86400000;
    Object.assign(item, {
      as_of: feed.as_of,
      age_days: age,
      state: age > feed.stale_days ? 'stale' : age > feed.aging_days ? 'aging' : 'current',
    });
  }
  assessments(data);
  reconcileScans(data);
  return pack;
}
