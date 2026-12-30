// Activity: how fast the heart rate drops after each interval.
import { COLORS, GRAY, lineChart, pointsOf } from '../../lib/charts.js';
import { workoutGroup } from '../../lib/chart-workouts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing, newestFirst, oldestFirst } from '../../lib/data.js';
import { addCell, addNumber, encodeValue, make, mark, span, tile } from '../../lib/dom.js';
import { DAY, num, signed } from '../../lib/format.js';
import { fill, words } from '../../lib/text.js';

const hrrRows = () => getRows('hrr_summary');

const hrrStat = (id) => hrrRows().find((r) => r.id === id) || {};

const hrrSessions = () => getRows('hrr_sessions');

dash.draw('hr_tiles', (el) => {
  if (missing(el, ['hrr_summary', 'hrr_sessions'], true)) return;
  const n = hrrStat('ph_last_90_days');
  const phase = hrrStat('ph_now');
  const t2 = hrrStat('trend_hrr120');
  const z2 = hrrStat('trend_z5_hrr120');
  const P = hrrSessions().filter((r) => r.kind === 'polar');
  const nInt = d3.sum(P, (r) => +r.n_intervals || 0);
  const nZ = d3.sum(P, (r) => +r.z5_n || 0);
  const nSz = P.filter((r) => +r.z5_n > 0).length;
  const det = (f) => span('median ', words('phase.now.since'), ' ', mark('hrr_summary', f, 'id=ph_now', num(phase[f], 1)));
  const ci = (r, id) =>
    span(
      '95% ',
      mark('hrr_summary', 'ci_lo', `id=${id}`, signed(r.ci_lo, 1)),
      ' to ',
      mark('hrr_summary', 'ci_hi', `id=${id}`, signed(r.ci_hi, 1)),
      r.verdict ? `, ${r.verdict}` : '',
    );
  el.replaceChildren(
    tile(
      '1 min after the peak, last 90 days',
      mark('hrr_summary', 'hrr60', 'id=ph_last_90_days', num(n.hrr60, 1)),
      'bpm',
      det('hrr60'),
    ),
    tile(
      '2 min after the peak, last 90 days',
      mark('hrr_summary', 'hrr120', 'id=ph_last_90_days', num(n.hrr120, 1)),
      'bpm',
      det('hrr120'),
    ),
    tile(
      'Interval peak, last 90 days',
      mark('hrr_summary', 'peak', 'id=ph_last_90_days', num(n.peak, 0)),
      'bpm',
      `${num(n.sessions, 0)} sessions`,
    ),
    tile(
      '2-min recovery, change a year at the same peak',
      mark('hrr_summary', 'slope', 'id=trend_hrr120', signed(t2.slope, 1)),
      'bpm',
      ci(t2, 'trend_hrr120'),
    ),
    tile(
      words('activity.hrr.zone5-tile'),
      mark('hrr_summary', 'slope', 'id=trend_z5_hrr120', signed(z2.slope, 1)),
      'bpm a year',
      span(
        '2-min recovery at the same peak; ',
        ci(z2, 'trend_z5_hrr120'),
        '. ',
        num(nZ, 0),
        ' of ',
        num(nInt, 0),
        ' intervals, in ',
        num(nSz, 0),
        ' of ',
        num(P.length, 0),
        ' ',
        words('activity.hrr.zone5-peaked'),
      ),
      'info',
    ),
  );
});

const zone5Only = () => dash.picked('hr-ints') === 'z5';

const bpm = (v) => `${num(v, 1)} bpm`;

// a long gap between two points breaks the line instead of bridging it
const gapBreak = (pts, days) =>
  pts.flatMap((p, i) =>
    i && p.x - pts[i - 1].x > days * DAY ? [{ x: new Date((+p.x + +pts[i - 1].x) / 2), y: null }, p] : [p],
  );

// Median of the last k points; keeps the row for the tooltip
const rollingMedian = (pts, k) =>
  pts.map((p, i) => {
    const window = pts.slice(Math.max(0, i - k + 1), i + 1);
    return { ...p, y: window.length >= Math.min(3, k) ? d3.median(window, (q) => q.y) : null };
  });

dash.draw('ch_hrr', (el) => {
  if (missing(el, ['hrr_sessions'])) return;
  const zone5 = zone5Only();
  const sessions = oldestFirst(
    hrrSessions().filter((r) => r.kind === 'polar'),
    'date',
  );
  const points = (field) => pointsOf(sessions, zone5 ? `z5_${field}` : field).filter((p) => p.y !== null);
  const median = (pts) => gapBreak(rollingMedian(pts, 6), 45);
  const [after1, after2] = [points('hrr60'), points('hrr120')];
  lineChart(el, {
    height: 240,
    snap: 5,
    y0: true,
    yFmt: (v) => num(v, 0),
    empty: zone5 ? words('activity.hrr.zone5-empty') : 'No interval sessions with strap data yet.',
    aria: `Heart rate recovery 1 and 2 minutes after each 4x4 interval peak${zone5 ? words('activity.hrr.zone5-aria') : ''}, each session and the median of the last 6 sessions`,
    points: [
      { name: '2 min, this session', pts: after2, color: GRAY, r: 2.5, fmt: bpm },
      { name: '1 min, this session', pts: after1, color: GRAY, hollow: true, r: 2.5, fmt: bpm },
    ],
    series: [
      { name: '2 min, last 6 sessions', pts: median(after2), color: COLORS[0], fmt: bpm },
      { name: '1 min, last 6 sessions', pts: median(after1), color: COLORS[1], fmt: bpm },
    ],
    tipRow: (r) => [
      zone5
        ? `n = ${num(r.z5_n, 0)} of ${num(r.n_intervals, 0)} ${words('activity.hrr.zone5-tip')} (median peak ${num(r.z5_peak, 0)} bpm)`
        : `n = ${num(r.n_intervals, 0)} intervals, median peak ${num(r.peak, 0)} bpm`,
      'Lines: median of the latest 6 sessions (n = 6)',
    ],
  });
});

dash.draw('hr_z5note', (el) => {
  if (missing(el, ['hrr_summary', 'hrr_sessions'], true)) return;
  const all = hrrStat('ph_now');
  const slopeAll = hrrStat('trend_hrr120');
  const slope = hrrStat('trend_z5_hrr120');
  const both = hrrStat('z5_vs_sub');
  const higher = hrrStat('z182');
  const strap = hrrSessions().filter((r) => r.kind === 'polar');
  const stat = (f, id, text) => mark('hrr_summary', f, `id=${id}`, text);
  el.replaceChildren(
    ...fill('activity.hrr.zone5-note', {
      sessions: num(strap.length, 0),
      lowest: num(strap.length ? d3.min(strap, (r) => +r.hr_max) : null, 0),
      zone5: num(
        d3.sum(strap, (r) => +r.z5_n || 0),
        0,
      ),
      intervals: num(
        d3.sum(strap, (r) => +r.n_intervals || 0),
        0,
      ),
      min1: stat('z5_hrr60', 'ph_now', num(all.z5_hrr60, 1)),
      min1All: num(all.hrr60, 1),
      min2: stat('z5_hrr120', 'ph_now', num(all.z5_hrr120, 1)),
      min2All: num(all.hrr120, 1),
      slope: stat('slope', 'trend_z5_hrr120', signed(slope.slope, 1)),
      slopeAll: signed(slopeAll.slope, 1),
      both: num(both.sessions, 0),
      gap: signed(both.slope, 1),
      higherN: num(higher.z5_ints, 0),
      higher: stat('slope', 'z182', signed(higher.slope, 1)),
      higherLo: signed(higher.ci_lo, 1),
      higherHi: signed(higher.ci_hi, 1),
      higherVerdict: higher.verdict || '—',
    }),
  );
});

const QUARTER_COLUMNS = [
  ['sessions', 0, 'hd-lo'],
  ['hrr60', 1],
  ['hrr120', 1],
  ['peak', 0],
  ['z5_hrr60', 1],
  ['z5_hrr120', 1],
  ['z5_ints', 0, 'hd-lo'],
  ['apple', 1, 'hd-lo'],
];

dash.draw('t_hrr_q', (el) => {
  if (missing(el, ['hrr_summary'], true)) return;
  const rows = hrrRows().filter((r) => r.sessions > 0);
  const quarters = rows.filter((r) => r.kind === 'quarter');
  const phases = rows.filter((r) => r.kind === 'phase' && r.id !== 'ph_last_90_days');
  el.replaceChildren(
    ...[...newestFirst(quarters, 'period'), ...phases].map((r) => {
      const tr = make('tr', r.kind === 'phase' ? 'hd-ref-row' : '');
      addCell(tr, r.label + (r.partial ? ' (so far)' : ''));
      const cells = QUARTER_COLUMNS.map(([field, decimals, className]) =>
        addNumber(tr, 'hrr_summary', field, `id=${encodeValue(r.id)}`, num(r[field], decimals), className),
      );
      if (r.apple_n > 0) cells.at(-1).append(` (${num(r.apple_n, 0)})`);
      return tr;
    }),
  );
});

dash.draw('hr_count', (el) => {
  if (missing(el, ['hrr_sessions'], true)) return;
  const rows = hrrSessions().filter((r) => r.kind === 'apple' && Number.isFinite(r.hrr_apple));
  el.textContent = `(${rows.filter((r) => workoutGroup(r.workout_type) === el.dataset.k).length})`;
});

dash.draw('ch_hrr_apple', (el) => {
  if (missing(el, ['hrr_sessions'])) return;
  const readings = oldestFirst(
    hrrSessions().filter((r) => r.kind === 'apple'),
    'date',
  );
  const points = pointsOf(readings, 'hrr_apple').filter((p) => p.y !== null);
  const group = (key) => points.filter((p) => workoutGroup(p.r.workout_type) === key);
  lineChart(el, {
    height: 200,
    snap: 20,
    y0: true,
    yFmt: (v) => num(v, 0),
    aria: 'Apple Watch 1-minute heart rate recovery after workouts, by workout type, with the median of the last 10 readings',
    points: [
      { name: 'After a run', pts: group('run'), color: COLORS[0], r: 3, fmt: bpm },
      { name: 'After a walk or hike', pts: group('walk'), color: COLORS[2], r: 2.5, fmt: bpm },
      { name: 'Unmatched workout', pts: group('unmatched'), color: GRAY, hollow: true, r: 2.5, fmt: bpm },
      { name: 'Other workout', pts: group('other'), color: COLORS[4], r: 2.5, fmt: bpm },
    ],
    series: [{ name: 'Median of the last 10', pts: gapBreak(rollingMedian(points, 10), 60), color: COLORS[3], fmt: bpm }],
    tipRow: (r) => [workoutGroup(r.workout_type) === 'unmatched' ? 'Workout not found' : `After: ${spaced(r.workout_type)}`],
  });
});

// 'HighIntensityIntervalTraining' as 'high intensity interval training'
const spaced = (name) => name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
