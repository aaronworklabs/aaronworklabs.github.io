// Local simulations use the same daily observations and window calculations as the release.
// This module is never imported by the release build.
import { readFileSync } from 'node:fs';
import { evidenceFor } from './metrics.mjs';

const DAY = 86_400_000;
const staleDays = { sleep_daily: 7, nutrition_daily: 30 };

function requireValue(pass, reason) {
  if (!pass) throw new Error(reason);
}

function day(value) {
  const stamp = typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) ? Date.parse(value) : NaN;
  requireValue(
    Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === value,
    'Use a valid local calendar date in YYYY-MM-DD format.',
  );
  return value;
}

function number(value, field, max, optional = true) {
  if (value == null && optional) return null;
  requireValue(
    Number.isFinite(value) && value >= 0 && value <= max,
    'Expected a nonnegative number in range for ' + field + '. Check the source units.',
  );
  return value;
}

function sleep(minutes, hrv, lowest) {
  return {
    total_min: number(minutes, 'sleep minutes', 1440, false),
    hrv_oura_ms: number(hrv, 'HRV in ms', 5000),
    lowest_hr: number(lowest, 'lowest pulse in bpm', 500),
  };
}

function food(complete, energy, fat, fiber, sodium, protein) {
  requireValue(typeof complete === 'boolean', 'Each food day needs a true or false completeness flag.');
  const result = {
    logged: complete,
    kcal: number(energy, 'energy in kcal', 50000),
    satfat_g: number(fat, 'saturated fat in g', 5000),
    fiber_g: number(fiber, 'fiber in g', 5000),
    sodium_mg: number(sodium, 'sodium in mg', 100000),
    protein_g_kg: number(protein, 'protein in g/kg', 50),
  };
  requireValue(
    !complete || Object.values(result).some(Number.isFinite),
    'A complete food day must contain at least one measured nutrient.',
  );
  return result;
}

// Precedence applies to a whole day, so no meal or night can silently be counted twice.
// These are explicit demonstration formats, not promises about vendor export versions.
const sleepUnits = { hrv: 'ms', pulse: 'bpm' };
const foodUnits = { energy: 'kcal', fat: 'g', fiber: 'g', sodium: 'mg', protein: 'g/kg' };
const adapters = {
  oura: {
    name: 'Oura',
    table: 'sleep_daily',
    priority: 1,
    collection: 'nights',
    units: { duration: 's', ...sleepUnits },
    parse: (row) =>
      sleep(
        number(row.total_sleep_duration, 'sleep seconds', 86400, false) / 60,
        row.average_hrv,
        row.lowest_heart_rate,
      ),
  },
  watch: {
    name: 'Watch',
    table: 'sleep_daily',
    priority: 2,
    collection: 'days',
    units: { duration: 'min', ...sleepUnits },
    parse: (row) => sleep(row.sleep_minutes, row.hrv_ms, row.low_bpm),
  },
  cronometer: {
    name: 'Cronometer',
    table: 'nutrition_daily',
    priority: 1,
    collection: 'days',
    units: foodUnits,
    parse: (row) => food(row.logged, row.energy, row.saturated_fat, row.fiber, row.sodium, row.protein_per_kg),
  },
  myfitnesspal: {
    name: 'MyFitnessPal',
    table: 'nutrition_daily',
    priority: 2,
    collection: 'diary',
    units: { ...foodUnits, sodium: 'g' },
    parse: (row) => {
      const sums = row.totals ?? {};
      const sodium = number(sums.sodium_g, 'sodium in g', 100);
      return food(
        row.complete,
        sums.calories,
        sums.saturated,
        sums.fibre,
        sodium === null ? null : Number((sodium * 1000).toFixed(6)),
        sums.protein_per_kg,
      );
    },
  },
};

function parseFile(file, asOf) {
  requireValue(
    typeof file?.provider === 'string' && Object.hasOwn(adapters, file.provider),
    'Unknown provider. See the four examples in docs/profiles.md.',
  );
  const adapter = adapters[file.provider];
  for (const [field, unit] of Object.entries(adapter.units)) {
    requireValue(file.units?.[field] === unit, adapter.name + ' expects ' + field + ' in ' + unit + '.');
  }
  requireValue(
    Object.keys(file.units).every((k) => Object.hasOwn(adapter.units, k)),
    adapter.name + ' contains an unsupported unit declaration.',
  );
  const rows = file[adapter.collection];
  requireValue(Array.isArray(rows) && rows.length > 0, 'Expected a nonempty ' + adapter.collection + ' list.');
  const identities = new Set();
  return rows.map((row, index) => {
    try {
      requireValue(
        typeof row?.id === 'string' && /^[\w.-]{1,80}$/.test(row.id),
        'Provide a short, stable row ID using letters, digits, underscores, periods or hyphens.',
      );
      requireValue(!identities.has(row.id), 'Duplicate ID inside the same file.');
      identities.add(row.id);
      const date = day(row.date);
      requireValue(date <= asOf, 'Observation is after the requested cutoff.');
      return {
        adapter,
        row: { id: file.provider + '-' + row.id, date, source: adapter.name, ...adapter.parse(row) },
      };
    } catch (error) {
      throw new Error(adapter.name + ' row ' + (index + 1) + '. ' + error.message);
    }
  });
}

function observations(files, asOf) {
  const byId = new Map();
  const sourceDays = new Set();
  const winners = new Map();
  const latest = new Map();
  let duplicates = 0;
  let overlaps = 0;
  for (const file of files) {
    for (const candidate of parseFile(file, asOf)) {
      const { adapter, row } = candidate;
      const previous = byId.get(row.id);
      if (previous) {
        requireValue(JSON.stringify(previous) === JSON.stringify(row), 'Conflicting reimport of a source ID.');
        duplicates++;
        continue;
      }
      byId.set(row.id, row);
      const sourceDay = row.source + ':' + row.date;
      requireValue(!sourceDays.has(sourceDay), 'Multiple IDs for one day from the same source. Resolve before import.');
      sourceDays.add(sourceDay);
      if (!latest.has(adapter) || row.date > latest.get(adapter)) latest.set(adapter, row.date);
      const key = adapter.table + ':' + row.date;
      const current = winners.get(key);
      if (current) {
        overlaps++;
        const complete = row.logged !== false;
        const wasComplete = current.row.logged !== false;
        const priorityWins = adapter.priority < current.adapter.priority;
        const replace = complete === wasComplete ? priorityWins : complete;
        if (!replace) continue;
      }
      winners.set(key, candidate);
    }
  }
  const data = {};
  const ordered = [...winners.values()].sort(
    (a, b) => a.row.date.localeCompare(b.row.date) || a.adapter.table.localeCompare(b.adapter.table),
  );
  for (const { adapter, row } of ordered) (data[adapter.table] ??= []).push(row);
  const sources = Array.from(latest, ([adapter, through]) => {
    const age = (Date.parse(asOf) - Date.parse(through)) / DAY;
    const staleAfter = staleDays[adapter.table];
    return {
      name: adapter.name,
      through,
      age,
      staleAfter,
      stale: age > staleAfter,
      selected: data[adapter.table].filter((row) => row.source === adapter.name).length,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { data, sources, duplicates, overlaps };
}

export function profile(files, { asOf, goals = {} } = {}) {
  day(asOf);
  requireValue(Array.isArray(files) && files.length > 0, 'Provide at least one export.');
  const { data, sources, duplicates, overlaps } = observations(files, asOf);
  for (const key of Object.keys(goals)) {
    requireValue(
      ['satfat', 'sleep_total'].includes(key) && Number.isFinite(goals[key]) && goals[key] > 0,
      'Only positive saturated fat or sleep duration targets are supported.',
    );
  }
  const tabs = ['overview'];
  const available = [];
  const missing = [];
  if (data.sleep_daily) {
    tabs.push('sleep');
    available.push('Sleep duration by night');
    if (data.sleep_daily.some((r) => r.hrv_oura_ms !== null)) available.push('Nightly heart rate variability');
    else missing.push('HRV needs a measured nightly value.');
    if (data.sleep_daily.some((r) => r.lowest_hr !== null)) available.push('Lowest overnight heart rate');
    else missing.push('Overnight pulse needs a nightly minimum.');
  } else missing.push('Add sleep records for nightly trends.');
  if (data.nutrition_daily) {
    tabs.push('food');
    available.push('Food log coverage');
    if (data.nutrition_daily.some((r) => r.logged)) available.push('Nutrients from complete days');
    else missing.push('Complete days are needed for nutrient averages.');
  } else missing.push('Add a food diary for nutrition trends.');
  missing.push('Training, body scans and labs have no input in these examples.');
  tabs.push('data');
  data.freshness = sources.map((s) => ({
    source: s.name,
    as_of: s.through,
    aging_days: Math.floor(s.staleAfter / 2),
    stale_days: s.staleAfter,
  }));
  data.evidence = evidenceFor(data, asOf, goals).filter((e) => data[e.source].some((r) => Number.isFinite(r[e.field])));
  // Export age and measurement age can differ if the last several rows are incomplete.
  for (const e of data.evidence) {
    const lastValid = data[e.source].findLast((r) => r.logged !== false && Number.isFinite(r[e.field]));
    const limit = staleDays[e.source];
    e.stale = !lastValid || (Date.parse(asOf) - Date.parse(lastValid.date)) / DAY > limit;
    if (e.stale) e.status = 'insufficient';
  }
  return {
    profile: { asOf, fictional: false, tabs, sources, available, missing, duplicates, overlaps },
    data,
    text: { 'page.today': asOf },
    rows: {},
  };
}

const example = (name) => JSON.parse(readFileSync(new URL('../examples/' + name + '.json', import.meta.url), 'utf8'));

export function demo(name) {
  const asOf = '2024-02-29';
  const goals = {};
  let files;
  switch (name) {
    case 'sleep':
      files = [example('oura')];
      break;
    case 'food':
      files = [example('cronometer')];
      break;
    case 'mfp':
      files = [example('myfitnesspal')];
      break;
    case 'sparse': {
      const diary = example('cronometer');
      diary.days = diary.days.filter((r) => r.date !== '2024-02-14');
      files = [diary];
      break;
    }
    case 'mixed': {
      const ring = example('oura');
      files = [ring, example('watch'), example('cronometer'), ring];
      break;
    }
    case 'boundary':
    case 'changed': {
      const diary = example('cronometer');
      for (const row of diary.days) row.saturated_fat = 24;
      if (name === 'changed') diary.days.at(-1).saturated_fat = 52;
      files = [diary];
      goals.satfat = 25;
      break;
    }
    default:
      throw new Error('Choose sleep, food, mfp, sparse, mixed, boundary or changed.');
  }
  const pack = profile(files, { asOf, goals });
  pack.profile.fictional = true;
  return pack;
}
