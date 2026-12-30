// Training: workout time, effort, and the night after each kind of session.
import { COLORS, lineChart } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing, newestFirst } from '../../lib/data.js';
import { addCell, addNumber, make, mark, span, tile } from '../../lib/dom.js';
import { effectRow } from '../../lib/effects.js';
import { forestPlot } from '../../lib/forest.js';
import { DAY, hourTicks, hoursMinutes, isNumber, num, parseDate } from '../../lib/format.js';
import { words } from '../../lib/text.js';

const workoutStat = (id) => getRows('workout_summary').find((r) => r.id === id) || {};

dash.draw('wk_tiles', (el) => {
  if (missing(el, ['workout_summary'], true)) return;
  const T = [
    ['Training time, walks excluded', 'all', 'min_per_wk', 'min a week', 0],
    ['Lifting', 'all', 'lift_min_wk', 'min a week', 0],
    ['Cardio', 'all', 'cardio_min_wk', 'min a week', 0],
    ['Zone 2', 'all', 'z2_min_wk', 'min a week', 0],
    ['Interval sessions', 'all', 'int_wk', 'a week', 1],
    ['Working sets per hour', 'lift', 'sets_hr_med', 'sets/h, median', 1],
    ['Hard sets (estimated)', 'lift', 'hard_wk', 'a week', 1],
    ['Hard leg sets (estimated)', 'lift', 'hard_legs_wk', 'a week', 1],
  ];
  el.replaceChildren(
    ...T.map(([lab, k, f, u, d]) => {
      const a = `last_12w_${k}`;
      const b = `phase_now_${k}`;
      const c = `phase_before_${k}`;
      return tile(
        `${lab}, last 12 weeks`,
        mark('workout_summary', f, `id=${a}`, num(workoutStat(a)[f], d)),
        u,
        span(
          words('phase.now.since'),
          ' ',
          mark('workout_summary', f, `id=${b}`, num(workoutStat(b)[f], d)),
          ' · ',
          words('phase.before.name'),
          ' ',
          mark('workout_summary', f, `id=${c}`, num(workoutStat(c)[f], d)),
        ),
      );
    }),
  );
});

const rolling8 = (pts) =>
  pts.map((p, i) => {
    const s = pts.slice(Math.max(0, i - 7), i + 1).filter((q) => q.y !== null);
    return { x: p.x, y: s.length >= 4 ? d3.mean(s, (q) => q.y) : null, wk: p.wk };
  });

const workoutPoints = (f, since) =>
  getRows('workouts_weekly')
    .map((r) => ({ x: new Date(+parseDate(r.week) + 3 * DAY), y: f(r), wk: parseDate(r.week) }))
    .filter((p) => p.x >= since && p.y !== null && !isNaN(p.y));

dash.draw('ch_wk_min', (el) => {
  if (missing(el, ['workouts_weekly'])) return;
  const since = parseDate(words('training.time-from'));
  const lift = rolling8(workoutPoints((r) => +r.lift_min || 0, since));
  const card = rolling8(workoutPoints((r) => (+r.cycle_min || 0) + (+r.run_min || 0) + (+r.other_min || 0), since));
  lineChart(el, {
    height: 200,
    aria: 'Lifting and cardio minutes per week, 8-week average',
    snap: 6,
    y0: true,
    yFmt: (v) => hoursMinutes(v),
    yTicks: hourTicks,
    series: [
      { name: 'Lifting', pts: lift, fmt: (v) => `${hoursMinutes(v)} a week` },
      { name: 'Cardio', pts: card, color: COLORS[1], fmt: (v) => `${hoursMinutes(v)} a week` },
    ],
  });
});

dash.draw('ch_wk_eff', (el) => {
  if (missing(el, ['workouts_weekly'])) return;
  const since = parseDate(words('training.time-from'));
  const n = (v) => (isNumber(v) ? +v : null);
  lineChart(el, {
    height: 200,
    aria: 'Working sets and estimated hard sets per hour of lifting, 8-week average',
    snap: 6,
    y0: true,
    yFmt: (v) => num(v, 0),
    series: [
      { name: 'Working sets an hour', pts: rolling8(workoutPoints((r) => n(r.sets_per_hr), since)), fmt: (v) => num(v, 1) },
      {
        name: 'Hard sets an hour (est.)',
        pts: rolling8(workoutPoints((r) => n(r.hard_per_hr), since)),
        color: COLORS[1],
        fmt: (v) => num(v, 1),
      },
    ],
  });
});

// [which workouts, field, decimals, class]
const SUMMARY_COLUMNS = [
  ['all', 'min_per_wk', 0],
  ['all', 'lift_min_wk', 0],
  ['all', 'cardio_min_wk', 0, 'hd-lo'],
  ['all', 'z2_min_wk', 0],
  ['all', 'int_wk', 1],
  ['lift', 'sets_hr_med', 1],
  ['lift', 'hard_wk', 1],
  ['lift', 'hard_legs_wk', 1, 'hd-lo'],
  ['lift', 'density_med', 0, 'hd-lo'],
  ['all', 'trimp_wk', 0, 'hd-lo'],
];

dash.draw('t_wk_sum', (el) => {
  if (missing(el, ['workout_summary'], true)) return;
  const phases = [
    ['phase_before', words('phase.before.long')],
    ['phase_now', words('phase.now.long')],
    ['last_12w', 'Last 12 weeks'],
  ];
  const quarters = newestFirst(
    getRows('workout_summary').filter((r) => r.period_type === 'quarter' && r.klass === 'all'),
    'start',
  );
  el.replaceChildren(
    ...phases.map(([period, label]) => summaryRow(period, label, 'hd-ref-row')),
    ...quarters.slice(0, 8).map((r) => summaryRow(r.period.replace(' ', '_'), r.period + (r.partial ? ' (so far)' : ''))),
  );
});

function summaryRow(period, label, className) {
  const tr = make('tr', className);
  addCell(tr, label);
  SUMMARY_COLUMNS.forEach(([workouts, field, decimals, cellClass]) => {
    const id = `${period}_${workouts}`;
    addNumber(tr, 'workout_summary', field, `id=${id}`, num(workoutStat(id)[field], decimals), cellClass);
  });
  return tr;
}

const SESSION_LABEL = {
  lift_sets10: 'Each 10 extra lifting sets that day',
  z2_30: 'Each 30 extra min of zone 2 cardio',
  intervals: 'An interval session that day (vs none)',
  walk_30: 'Each 30 extra min of walking',
};

dash.draw('ch_wk_fx', (el) => {
  if (missing(el, ['workout_effects'], true)) return;
  const outcome = dash.picked('wk-outcome');
  const rows = getRows('workout_effects').filter((r) => r.outcome === outcome);
  forestPlot(
    el,
    rows.map((r) => effectRow(r, () => SESSION_LABEL[r.exposure] || `${r.exposure_label}, ${r.unit_label}`)),
    { aria: 'Next-night change after each kind of session, with 95% intervals' },
  );
});
