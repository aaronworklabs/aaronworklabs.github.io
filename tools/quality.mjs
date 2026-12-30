// One declared check per feed. Daily coverage tests calendar days, never the
// frequency of an event feed, for which no sampling schedule is known.
const feeds = {
  'Apple Watch': ['activity_daily', 'steps'],
  Oura: ['sleep_daily', 'total_min', 1440],
  Boostcamp: ['training_lifts', 'e1rm_top_lb', Infinity, 'lift'],
  Cronometer: ['nutrition_daily', 'kcal'],
  Withings: ['weight_daily', 'weight_lb'],
  DEXA: ['dexa_scans', 'lean_tissue_lbs_normalized', Infinity, 'scan_id'],
  'Lab results': ['labs', 'value', Infinity, 'biomarker'],
};
const days = (a, b) => (Date.parse(a) - Date.parse(b)) / 86400000;

export function quality(pack) {
  const { data: d, text } = pack;
  const today = text['page.today'];
  const end = d.assessments.find((r) => r.id === 'build').refreshed;
  if (new Set(d.freshness.map((r) => r.source)).size !== 7 || d.freshness.length !== 7)
    throw Error('Expected seven distinct sample feeds');
  d.quality = d.freshness.map((s) => {
    const [key, field, max = Infinity, eventKey] = feeds[s.source];
    const rows = d[key],
      keys = new Set(),
      dates = new Set();
    if (!rows?.length) throw Error('No records for ' + s.source);
    for (const r of rows) {
      const { date } = r;
      if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date > end)
        throw Error(key + ' invalid date ' + date);
      const id = eventKey ? r[eventKey] : date;
      if (!id || keys.has(date + '|' + id)) throw Error(key + ' missing or duplicate key ' + date + ' ' + id);
      keys.add(date + '|' + id);
      const v = r[field];
      if (v == null || r.logged === false) continue;
      if (!Number.isFinite(v) || v < 0 || v > max) throw Error(key + '.' + field + ' out of range on ' + date);
      dates.add(date);
    }
    const sorted = [...dates].sort(),
      last = sorted.at(-1);
    if (!last) throw Error('No usable readings for ' + key);
    s.as_of = last;
    const age = days(today, last);
    const n = sorted.filter((x) => days(end, x) < 28).length;
    const checks = d.evidence.filter((e) => e.source === key);
    for (const e of checks) {
      const got = rows.filter(
        (r) =>
          r.date >= e.start &&
          r.date <= e.end &&
          (key !== 'nutrition_daily' || r.logged === true) &&
          Number.isFinite(r[e.field]),
      ).length;
      if (e.included !== got) throw Error(key + ' coverage mismatch for ' + e.id);
    }
    const note = checks.length
      ? checks.length + ' counts reconciled'
      : key === 'dexa_scans'
        ? '7 scan series checked'
        : 'Identity checked';
    return {
      source: s.source,
      coverage: sorted[0] + ' – ' + last,
      last_ingest: last + ' · ' + age + ' d old',
      validation:
        keys.size +
        ' unique keys · 0 duplicates · ' +
        field +
        ' ' +
        (Number.isFinite(max) ? '0–' + max : '≥ 0') +
        ' · ' +
        note,
      known_gaps: eventKey
        ? dates.size + ' event dates · no daily schedule'
        : 28 - n + ' of 28 days missing or incomplete',
    };
  });
  return pack;
}
