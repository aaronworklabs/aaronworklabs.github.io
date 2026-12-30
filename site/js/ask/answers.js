import { windowFor, pairFor, splitFor } from './analysis.js';
import { back } from '../lib/observations.js';
import { num, signed, longDate, shortDate } from '../lib/format.js';

const statuses = { met: 'Met', missed: 'Missed', observed: 'No target', insufficient: 'Withheld' };
const exactNumber = (v) => v.toLocaleString('en-US', { maximumSignificantDigits: 17 });
const goal = (e) => (e.op ? (e.op === '<' ? '< ' : '≥ ') + exactNumber(e.threshold) + ' ' + e.unit : '—');
const value = (e, v) => (v == null ? '—' : num(v, e.precision) + ' ' + e.unit);
const coverage = (e) => e.included + '/' + e.days;
const period = (e) => shortDate(e.start) + ' – ' + longDate(e.end);
const endFor = (p) => p.profile?.asOf ?? p.data.assessments.find((r) => r.id === 'build').refreshed;
const grid = (headers, rows) => ({ headers, rows });
const note = (title, body) => ({ title, body });
const subject = (e) => (e.label.toLowerCase() === 'hrv' ? 'HRV' : e.label.toLowerCase());

function missing(pack) {
  return {
    ...note(
      'That information is unavailable',
      'This profile has no matching records. Open Data to see the available measurements and source dates.',
    ),
    link: ['tab-data', 'Data'],
  };
}
function limits(e) {
  if (e.stale) return 'The source is stale, so comparisons and verdicts are withheld.';
  if (e.status === 'insufficient')
    return 'Only ' + coverage(e) + ' days have usable values. A verdict needs ' + Math.ceil((e.days * 7) / 10) + '.';
  if (e.delta === null) return 'There are too few earlier recordings to compare periods.';
  return (
    'The average changed by ' +
    signed(e.delta, e.precision) +
    ' ' +
    e.unit +
    ' from the preceding ' +
    e.priorDays +
    ' days (' +
    value(e, e.prior) +
    ').'
  );
}
function facts(rows) {
  return grid(
    ['Measure', 'Average', 'Prior', 'Change', 'Days'],
    rows.map((e) => [e.label, value(e, e.mean), value(e, e.prior), signed(e.delta, e.precision), coverage(e)]),
  );
}
function metricAnswer(rows) {
  const e = rows[0];
  if (rows.length === 2) {
    const [a, b] = rows;
    const title = rows.every((r) => r.delta !== null)
      ? rows.map((r) => r.label + ' ' + signed(r.delta, r.precision) + ' ' + r.unit).join('   ·   ')
      : 'Two measures, one window';
    return {
      title,
      body:
        'Compared with the preceding ' +
        e.priorDays +
        ' days. ' +
        (a.delta === null || b.delta === null
          ? 'Missing changes mean there is too little current or prior coverage, or the source is stale.'
          : 'Both changes use unrounded averages. They do not establish a relationship.'),
      table: facts(rows),
      metrics: rows,
      period: period(e),
    };
  }
  const title = e.mean == null ? 'No readings for ' + subject(e) : e.label + ' averaged ' + value(e, e.mean);
  const parts = [limits(e)];
  if (e.op && e.status !== 'insufficient') {
    const difference = e.mean - e.threshold;
    let detail =
      difference === 0
        ? 'Exactly at the threshold.'
        : value(e, Math.abs(difference)) + (difference > 0 ? ' above' : ' below') + ' the threshold.';
    if (difference !== 0 && Number(Math.abs(difference).toFixed(e.precision)) === 0)
      detail = 'The unrounded mean was ' + num(e.mean, 5) + ' ' + e.unit + '.';
    parts.unshift('Target ' + e.status + ' (' + goal(e) + '). ' + detail);
  }
  if (e.excluded) parts.push(e.excluded + ' of ' + e.days + ' dates were excluded.');
  return { title, body: parts.join(' '), metrics: rows, chart: e, period: period(e) };
}

function overview(pack, days, question) {
  const all = pack.data.evidence.map((r) => windowFor(pack, r.id, days));
  if (!all.length) return missing(pack);
  const goals = all.filter((e) => e.op);
  if (!goals.length || /chang|trend|improv|declin/i.test(question)) {
    const rows = all.filter((e) => e.delta !== null);
    return {
      title: !goals.length ? 'No personal targets are set' : rows.length + ' measures can be compared',
      body: rows.length
        ? 'The prior period covers the preceding ' +
          all[0].priorDays +
          ' days. Changes are in each measure’s own units.'
        : 'There is insufficient history for a comparison. Available averages are shown.',
      table: facts(rows.length ? rows : all),
      metrics: rows.length ? rows : all,
      period: period(all[0]),
    };
  }
  const priority = ['satfat', 'steps', 'sodium', 'sleep_total', 'fiber', 'protein_kg'];
  const list = goals.slice().sort((a, b) => priority.indexOf(a.id) - priority.indexOf(b.id));
  const n = list.filter((e) => e.status === 'missed').length,
    unknown = list.filter((e) => e.status === 'insufficient').length;
  const count = list.length - unknown;
  return {
    title: !count
      ? 'No goals can be assessed'
      : n
        ? n + ' of ' + count + ' targets missed'
        : 'All ' + count + ' assessed targets met',
    body:
      (n
        ? 'Outside the target range — ' +
          list
            .filter((e) => e.status === 'missed')
            .map((e) => e.label.toLowerCase())
            .join(', ') +
          '. '
        : '') +
      (unknown ? unknown + ' withheld for stale or incomplete records. ' : '') +
      'Verdicts use unrounded averages. Each target is specific to this profile.',
    table: grid(
      ['Measure', 'Average', 'Target', 'Days', 'Result'],
      list.map((e) => [e.label, value(e, e.mean), goal(e), coverage(e), statuses[e.status]]),
    ),
    metrics: list,
    period: period(all[0]),
    link: ['tab-overview', 'Overview'],
  };
}

function gaps(pack, rows, days) {
  const metrics = rows.length ? rows : pack.data.evidence.map((r) => windowFor(pack, r.id, days));
  if (!metrics.length) return missing(pack);
  const partial = metrics.filter((r) => r.excluded);
  const count = new Set(partial.flatMap((e) => e.records.filter((r) => r.reason).map((r) => r.date))).size;
  const title =
    count === 0
      ? 'Every date has a reading'
      : count + ' ' + (count === 1 ? 'date has' : 'dates have') + ' missing or excluded readings';
  return {
    title,
    body: 'Complete days count once. Missing entries never become zeros. The same date may be missing for several measures.',
    period: period(metrics[0]),
    metrics: partial.length ? partial : metrics,
    table: count
      ? grid(
          ['Measure', 'Coverage', 'Excluded dates'],
          partial.map((e) => [
            e.label,
            coverage(e),
            e.records
              .filter((r) => r.reason)
              .map((r) => shortDate(r.date) + ' · ' + r.reason)
              .join(' / '),
          ]),
        )
      : null,
  };
}

function span(e) {
  const valid = e.records.filter((r) => !r.reason).sort((a, b) => a.value - b.value);
  if (!valid.length)
    return {
      ...note('No eligible dates', 'There are no complete readings in this window.'),
      metrics: [e],
      period: period(e),
    };
  const low = valid[0].value,
    high = valid.at(-1).value;
  const dates = (v) =>
    valid
      .filter((r) => r.value === v)
      .map((r) => shortDate(r.date))
      .join(', ');
  return {
    title: e.label + ' ranged from ' + num(low, e.precision) + ' to ' + value(e, high),
    body:
      coverage(e) +
      ' eligible dates. Extreme values describe individual days, not a trend.' +
      (e.stale ? ' Source is stale.' : ''),
    table: grid(
      ['Reading', 'Value', 'Dates'],
      [
        ['Lowest', value(e, low), dates(low)],
        ['Highest', value(e, high), dates(high)],
      ],
    ),
    metrics: [e],
    chart: e,
    period: period(e),
  };
}

function weekend({ metric: e, weekdays: a, weekends: b, difference, reason }) {
  let title = 'Weekend comparison withheld';
  if (!reason)
    title =
      difference === 0
        ? 'Both averages were equal'
        : e.label +
          ' averaged ' +
          value(e, Math.abs(difference)) +
          (difference > 0 ? ' more' : ' less') +
          ' on weekends';
  return {
    title,
    body:
      reason ??
      'Saturday and Sunday are grouped together. Each observed day has equal weight. The groups can differ for many reasons, including changes in routine.',
    table: grid(
      ['Group', 'Recorded days', 'Average'],
      [
        ['Monday – Friday', a.n, value(e, a.mean)],
        ['Saturday – Sunday', b.n, value(e, b.mean)],
      ],
    ),
    period: period(e),
    metrics: [e],
    chart: e,
  };
}

function relation(pair) {
  const { x, y, lag, pairs, n, correlation: r, lo, hi, reason } = pair;
  const description = x.label + ' and ' + (lag ? 'next-day ' : 'same-day ') + subject(y);
  let title = description + ' · ' + n + ' pairs';
  const body = [reason];
  if (!reason) {
    const uncertain = lo !== null && lo <= 0 && hi >= 0;
    const direction = r > 0 ? 'higher ' : 'lower ';
    title = uncertain
      ? 'No clear linear relationship'
      : r === 0
        ? 'No linear relationship'
        : 'Higher ' +
          subject(x) +
          ' readings ' +
          (lag ? 'were followed by ' : 'coincided with ') +
          direction +
          subject(y) +
          (lag ? ' the next day' : '');
    body[0] = description + ' across ' + n + ' complete pairs. Pearson r = ' + signed(r, 3) + '.';
    if (lo !== null)
      body.push(
        'Approximate 95% interval ' +
          signed(lo, 3) +
          ' to ' +
          signed(hi, 3) +
          '. Related days can make the interval too narrow.',
      );
    else body.push('The Fisher interval is undefined for a perfect correlation.');
    body.push('This unadjusted association cannot establish cause. Schedule or training could explain the pattern.');
  }
  if (lag) body.push('Next day means exactly one calendar date later, within the selected window.');
  return {
    title,
    body: body.join(' '),
    period: period(x),
    metrics: [x, y],
    plot: reason ? null : pair,
    detail: {
      label: 'See ' + n + ' paired readings',
      ...grid(
        ['Date', x.label + ' (' + x.unit + ')', 'Outcome date', y.label + ' (' + y.unit + ')'],
        pairs.map((p) => [p.date, p.x, p.yDate, p.y]),
      ),
    },
  };
}

// Seven future days replace the seven oldest dates. No missing days are imputed.
export function pace(e) {
  const base = { period: period(e), metrics: [e] };
  if (!e.op)
    return {
      ...base,
      ...note('No target for ' + subject(e), 'A seven-day scenario needs a target set for this profile.'),
    };
  if (e.status === 'insufficient' || e.stale) return { ...base, ...note('Scenario withheld', limits(e)) };
  const retained = e.records.slice(7).filter((r) => !r.reason);
  const n = retained.length + 7;
  // Use integer arithmetic for ordinary decimal readings. An import can also
  // contain repeating fractions (e.g. sleep in seconds converted to minutes).
  const values = retained.map((r) => r.value);
  const precise = [e.threshold, ...values].every(
    (v) => Math.round(v * 1e6) / 1e6 === v && v * 1e6 <= Number.MAX_SAFE_INTEGER / n,
  );
  const scale = precise ? 1e6 : 1;
  const units = (v) => (precise ? Math.round(v * scale) : v);
  const total = values.reduce((s, v) => s + units(v), 0);
  const sum = total / scale;
  const budget = (units(e.threshold) * n - total) / scale;
  if (!Number.isFinite(budget))
    return { ...base, ...note('Scenario withheld', 'The target is outside the supported range.') };
  const strict = e.op === '<';
  const unit = e.unit.replace('/day', '');
  const cutoff = precise ? exactNumber(budget) : 'about ' + num(budget, 6);
  let title = 'Seven-day total for ' + subject(e) + ' · ' + (strict ? 'below ' : 'at least ') + cutoff + ' ' + unit;
  let detail =
    'The cutoff averages about ' + num(budget / 7, Math.max(1, e.precision)) + ' ' + e.unit + ' across the seven days.';
  if (budget <= 0) {
    title = strict
      ? 'The rolling target is out of reach in seven days'
      : 'The retained readings already cover the target';
    detail = strict
      ? 'Even seven zero readings would miss the strict limit.'
      : 'Any seven nonnegative readings would meet the minimum.';
  }
  const body =
    'For the 28 days ending ' +
    longDate(back(e.end, -7)) +
    ', ' +
    retained.length +
    ' observed days stay in the window. This scenario assumes seven new complete days. ' +
    detail +
    ' It describes the arithmetic only and gives no health advice.';
  const detailRows = e.records.map((r, i) => [
    r.date,
    i < 7 ? 'Leaves window' : 'Stays',
    r.reason || value(e, r.value),
  ]);
  return {
    ...base,
    title,
    body,
    detail: {
      label: 'See which days leave the window',
      ...grid(['Date', 'After seven days', 'Reading or exclusion'], detailRows),
    },
    table: grid(
      ['Rolling target', 'Retained total', 'Future days', 'New denominator'],
      [[goal(e), Number(sum.toFixed(6)), 7, n]],
    ),
    retained: retained.length,
    budget,
  };
}

// Match complete words so "health" cannot select ALT and non-HDL stays
// distinct from HDL. The report supplies both long names and abbreviations.
function namedLabs(latest, question) {
  const clean = (text) =>
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\bnon hdl\b/g, 'nonhdl')
      .replace(/\bapo b\b/g, 'apob')
      .replace(/\bhs crp\b/g, 'hscrp');
  const query = ' ' + clean(question) + ' ';
  const aliases = {
    'LDL-Cholesterol': ['ldl'],
    'HDL-Cholesterol': ['hdl'],
    'Non-HDL Cholesterol': ['nonhdl'],
    'Hemoglobin A1c (HbA1c)': ['a1c'],
    'Lipoprotein (a)': ['lp a', 'lpa'],
  };
  const named = latest.filter(({ biomarker }) => {
    const names = [biomarker, ...biomarker.split(/[()]/), ...(aliases[biomarker] ?? [])];
    return names.some((name) => clean(name).length >= 3 && query.includes(' ' + clean(name) + ' '));
  });
  if (!named.length && query.includes(' cholesterol ')) return latest.filter((r) => /cholesterol/i.test(r.biomarker));
  return named;
}

function special(pack, plan, q) {
  const { data: d, profile: p } = pack;
  if (plan.kind === 'sources') {
    const rows = p
      ? p.sources.map((s) => [s.name, s.through, s.age, s.stale ? 'Stale' : 'Current'])
      : d.freshness.map((s) => {
          const age = (Date.parse(pack.text['page.today']) - Date.parse(s.as_of)) / 86400000;
          return [s.source, s.as_of, age, age > s.stale_days ? 'Stale' : age > s.aging_days ? 'Aging' : 'Current'];
        });
    return {
      title: rows.length + ' data sources',
      body: 'Ages use the date of this profile. A current source can still have missing dates.',
      link: ['tab-data', 'Data'],
      table: grid(['Source', 'Through', 'Days old', 'State'], rows),
    };
  }
  if (plan.kind === 'model' && d.levers) {
    const rows = [
      d.levers.find((r) => r.id === 'lv_drinks_hrv_ln'),
      d.food_effects?.find((r) => r.id === 'hm_drinks_hrv_ln'),
    ].filter(Boolean);
    if (rows.length !== 2) return missing(pack);
    const unclear = rows.every((r) => r.ci_lo <= 0 && r.ci_hi >= 0);
    return {
      title: unclear ? 'Neither model shows a clear HRV association' : 'The estimates use different samples',
      body:
        'Each estimate is per 14 g of alcohol. ' +
        (unclear ? 'Both 95% intervals include zero. ' : '') +
        'These are illustrative model outputs. They cannot establish benefit or harm. A paired daily comparison uses a different method.',
      table: grid(
        ['Source', 'Nights', 'Estimate', '95% interval'],
        rows.map((r, i) => [
          i ? 'Food' : 'Sleep',
          r.n,
          signed(r.effect, 1) + '%',
          signed(r.ci_lo, 1) + '% to ' + signed(r.ci_hi, 1) + '%',
        ]),
      ),
      link: ['levers', 'Sleep model'],
    };
  }
  if (plan.kind === 'scans' && d.dexa_scans) {
    const conflicts = d.dexa_lsc.filter((r) => r.disputed);
    return {
      title: conflicts.length + ' conflicting scan readings',
      body: 'There is no authoritative report for these pairs. Changes based on disputed values are withheld. Normalized measurements and fitted trends have a separate meaning.',
      table: grid(
        ['Date', 'Measure', 'Summary', 'Trend file'],
        conflicts.map((r) => [
          r.date,
          r.label,
          r.reported + ' ' + r.unit,
          d.dexa_scans.find((s) => s.scan_id === r.scan_id).replaced_trend_readings[r.metric] + ' ' + r.unit,
        ]),
      ),
      link: ['scan-conflicts', 'Body'],
    };
  }
  if (plan.kind === 'labs' && d.labs) {
    const latest = d.labs.filter((r) => r.is_latest);
    const named = namedLabs(latest, q);
    const flagged = latest.filter((r) => r.status !== 'in_range');
    const show = named.length ? named : /outside|flag|above|below|out of|abnormal/i.test(q) ? flagged : latest;
    return {
      title: named.length
        ? 'Latest matching lab results'
        : flagged.length + ' of ' + latest.length + ' results outside the supplied range',
      body: 'Only the latest result for each marker is shown. Values and range labels come from the fictional report. These labels do not diagnose a condition.',
      table: grid(
        ['Marker', 'Date', 'Result', 'Supplied range'],
        show.map((r) => [r.biomarker, r.date, r.value_text + ' ' + r.units, r.range]),
      ),
      link: ['labs', 'Labs'],
    };
  }
  if (plan.kind === 'training' && d.training_lifts) {
    const end = endFor(pack),
      start = back(end, plan.days - 1);
    const rows = d.training_lifts.filter((r) => r.date >= start && r.date <= end);
    const days = new Set(rows.map((r) => r.date));
    const names = [...new Set(rows.map((r) => r.lift))].sort();
    return {
      title: days.size + ' recorded lifting days',
      body:
        rows.length +
        ' lift entries across ' +
        names.length +
        ' exercises. A day with multiple exercises counts once. Top weights are recorded loads, not estimated maximums.',
      period: period({ start, end }),
      table: grid(
        ['Lift', 'Dates logged', 'Highest load'],
        names.map((name) => {
          const group = rows.filter((r) => r.lift === name);
          return [name, new Set(group.map((r) => r.date)).size, Math.max(...group.map((r) => r.top_weight_lb)) + ' lb'];
        }),
      ),
      link: ['training', 'Training'],
    };
  }
  return missing(pack);
}

export function answer(pack, plan, question = '') {
  const { kind, ids, days, lag } = plan;
  if (kind === 'medical')
    return note(
      'I can help you check the record',
      'I can compare observations and explain coverage. Diagnosis, treatment and dosing are outside this dashboard. Try asking how a recorded measure changed.',
    );
  if (kind === 'unsupported')
    return note(
      'I couldn’t match that to an analysis',
      'Choose a recorded measure and a period of 7, 14, 28, 30 or 90 days. You can ask for daily averages, missing days, weekends, targets or a relationship between two measures.',
    );
  if (kind === 'summary') return overview(pack, days, question);
  const rows = ids.map((id) => windowFor(pack, id, days));
  if (rows.some((e) => !e)) return missing(pack);
  switch (kind) {
    case 'total': {
      const e = rows[0];
      const unit = e.unit.replace('/day', '');
      const title = e.included ? num(e.total, e.precision) + ' ' + unit + ' recorded' : 'No eligible readings';
      const body = [
        e.label + ' · ' + coverage(e) + ' days recorded.',
        e.excluded ? 'This is a partial total. Excluded dates have unknown values.' : '',
        e.stale ? 'The source is stale.' : '',
        e.included ? 'Daily average across eligible days was ' + value(e, e.mean) + '.' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return { title, body, period: period(e), chart: e, metrics: [e] };
    }
    case 'metric':
      return metricAnswer(rows);
    case 'split':
      return weekend(splitFor(pack, ids[0], days));
    case 'gaps':
      return gaps(pack, rows, days);
    case 'extremes':
      return span(rows[0]);
    case 'pair':
      return relation(pairFor(pack, ids[0], ids[1], days, lag));
    case 'pace':
      return pace(rows[0]);
    default:
      return special(pack, plan, question);
  }
}
