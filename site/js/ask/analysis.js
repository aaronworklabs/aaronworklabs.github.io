// Ask uses the dashboard's calendar, eligibility rules and unrounded observations.
import { aggregate, back, index } from '../lib/observations.js';

export function windowFor(pack, id, days = 28) {
  const base = pack.data.evidence?.find((e) => e.id === id);
  if (!base) return undefined;
  if (![7, 14, 28, 30, 90].includes(days)) throw RangeError('Unsupported observation window');

  // Profiles mark individual measurements stale. The public example also has gates.
  const stale = base.stale || pack.data.gates?.some((g) => g.id === id && g.stale);
  const metric = stale ? { ...base, stale: true, status: 'insufficient', delta: null } : base;
  if (days === 28) return metric; // Preserves the dashboard's preceding 90-day baseline.

  const { source, field, end, op, threshold } = metric;
  const rows = index(pack.data[source], source);
  const current = aggregate(rows, source, field, end, days);
  const before = aggregate(rows, source, field, back(end, days), days);
  const minimum = Math.ceil((7 * days) / 10);
  const enough = !stale && current.included >= minimum;
  const met = op === '<' ? current.mean < threshold : current.mean >= threshold;
  const prior = before.included >= minimum ? before.mean : null;
  return {
    ...metric,
    ...current,
    status: !enough ? 'insufficient' : !op ? 'observed' : met ? 'met' : 'missed',
    prior,
    priorIncluded: before.included,
    priorDays: days,
    priorStart: before.start,
    priorEnd: before.end,
    priorTotal: before.total,
    delta: enough && prior !== null ? current.mean - prior : null,
  };
}

function pearson(pairs) {
  // Center relative to an observed value so even a repeated decimal has zero variance.
  const first = pairs[0];
  const mx = pairs.reduce((sum, p) => sum + (p.x - first.x), 0) / pairs.length;
  const my = pairs.reduce((sum, p) => sum + (p.y - first.y), 0) / pairs.length;
  let xx = 0,
    yy = 0,
    xy = 0;
  for (const p of pairs) {
    const dx = p.x - first.x - mx;
    const dy = p.y - first.y - my;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  if (!xx || !yy) return null;
  return Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy)));
}

export function pairFor(pack, xId, yId, days = 28, lag = 0) {
  if (lag !== 0 && lag !== 1) throw RangeError('Unsupported day lag');
  const x = windowFor(pack, xId, days);
  const y = windowFor(pack, yId, days);
  const pairs = [];
  if (x && y) {
    // Look up the exact next calendar date. Never skip over a gap or leave the window.
    const outcomes = index(y.records, y.source);
    for (const r of x.records) {
      if (r.reason) continue;
      const outcome = outcomes.get(back(r.date, -lag));
      if (outcome && !outcome.reason) pairs.push({ date: r.date, x: r.value, y: outcome.value, yDate: outcome.date });
    }
  }

  const n = pairs.length;
  const result = { x, y, lag, pairs, n, correlation: null, lo: null, hi: null, reason: null };
  if (!x || !y) result.reason = 'Both measures are required for a comparison.';
  else if (x.stale || y.stale) result.reason = 'A source is stale. Refresh it before comparing.';
  else if (n < 14) result.reason = 'At least 14 complete pairs are required.';
  else {
    const r = pearson(pairs);
    result.correlation = r;
    if (r === null) result.reason = 'Both measures must vary across the paired dates.';
    else if (Math.abs(r) < 1) {
      // Approximate Fisher 95% interval. Serial dependence can make it too narrow.
      // This is descriptive, unadjusted for other factors, and cannot establish cause.
      const z = Math.atanh(r);
      const margin = 1.96 / Math.sqrt(n - 3);
      result.lo = Math.tanh(z - margin);
      result.hi = Math.tanh(z + margin);
    }
  }
  return result;
}

function summarize(values) {
  const n = values.length;
  return { n, mean: n ? values.reduce((sum, v) => sum + v, 0) / n : null };
}

export function splitFor(pack, id, days = 28) {
  const metric = windowFor(pack, id, days);
  const week = [],
    weekend = [];
  for (const r of metric?.records ?? []) {
    if (r.reason) continue;
    const day = new Date(r.date + 'T00:00:00Z').getUTCDay();
    (day === 0 || day === 6 ? weekend : week).push(r.value);
  }
  const weekdays = summarize(week);
  const weekends = summarize(weekend);
  let reason = null;
  if (!metric) reason = 'This measure is unavailable.';
  else if (metric.stale) reason = 'The source is stale. Refresh it before comparing.';
  else if (weekdays.n < 2 || weekends.n < 2) reason = 'At least two weekday and two weekend readings are required.';
  const difference = reason ? null : weekends.mean - weekdays.mean;
  return { metric, weekdays, weekends, difference, reason };
}
