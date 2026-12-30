// Activity: time in each heart-rate zone.
import { COLORS, GRAY, lineChart } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { awayFor, getRows, missing, newestFirst, oldestFirst } from '../../lib/data.js';
import { addCell, addNumber, encodeValue, make, mark, span, tile } from '../../lib/dom.js';
import { DAY, hoursMinutes, isNumber, longDate, num, parseDate, periodLabel } from '../../lib/format.js';
import { stackedBars } from '../../lib/stacked.js';
import { words } from '../../lib/text.js';

const zoneRows = () => getRows('zones_summary');

const zoneStat = (id) => zoneRows().find((r) => r.id === id) || {};

dash.draw('zn_tiles', (el) => {
  if (missing(el, ['zones_summary'], true)) return;
  const r12 = zoneStat('ph_last_12_weeks');
  const phase = zoneStat('ph_now');
  const zr = zoneStat('z2ride_now');
  const m = (f, id, t) => mark('zones_summary', f, `id=${id}`, t);
  el.replaceChildren(
    tile(
      'Cardio a week, last 12 weeks',
      m('pw_min', 'ph_last_12_weeks', hoursMinutes(r12.pw_min)),
      '',
      span('average ', words('phase.now.since'), ' ', m('pw_min', 'ph_now', hoursMinutes(phase.pw_min))),
    ),
    tile(
      'Zone 2 a week, last 12 weeks',
      m('pw_z2', 'ph_last_12_weeks', hoursMinutes(r12.pw_z2)),
      '',
      span('a zone 2 ride spends ', m('z2_share', 'z2ride_now', num(zr.z2_share, 0)), '% of its time in zone 2'),
    ),
    tile(
      'Easy share, last 12 weeks',
      m('easy_pct', 'ph_last_12_weeks', num(r12.easy_pct, 0)),
      '%',
      span(
        '80/20 means 80; moderate ',
        m('mod_pct', 'ph_last_12_weeks', num(r12.mod_pct, 0)),
        '%, hard ',
        m('hard_pct', 'ph_last_12_weeks', num(r12.hard_pct, 0)),
        '%',
      ),
    ),
    tile(
      'Guideline minutes, last 12 weeks',
      m('pw_mvpa_eq', 'ph_last_12_weeks', num(r12.pw_mvpa_eq, 0)),
      'a week',
      'against the 150 minimum; vigorous minutes count double',
    ),
  );
});

const ZONE_LABEL = words('activity.zones').map((label, i) => [`z${i}`, label]);

const zoneKeys = () => {
  const c = [
    [COLORS[0], 0.3],
    [COLORS[0], 0.6],
    [COLORS[0], 1],
    [GRAY, 1],
    [COLORS[1], 0.6],
    [COLORS[1], 1],
  ];
  return ZONE_LABEL.map(([k, label], i) => ({ k, label, color: c[i][0], op: c[i][1] }));
};

dash.draw('ch_zn', (el) => {
  if (missing(el, ['zones_summary'])) return;
  const per = dash.picked('zn-period');
  const wk = per === 'week';
  const f = wk ? 'c_' : 'pw_';
  const sfx = wk ? '' : ' a week';
  let R = oldestFirst(
    zoneRows().filter((r) => r.kind === per),
    'period',
  );
  if (wk) R = R.slice(-52);
  const AW = awayFor(per);
  stackedBars(el, {
    height: 240,
    keys: zoneKeys(),
    empty: 'No workouts in this range.',
    awayLabel: 'Away from home (shade: share of days)',
    aria: `Cardio minutes in each heart-rate zone, ${wk ? 'each week over the last 52 weeks' : `a week on average, by ${per}`}, with the days away from home shaded behind`,
    data: R.map((r) => {
      const v = {};
      ZONE_LABEL.forEach(([k]) => {
        v[k] = +r[f + k] || 0;
      });
      const lines =
        +r.c_min > 0
          ? ZONE_LABEL.slice()
              .reverse()
              .filter(([k]) => v[k] >= 0.5)
              .map(([k, label]) => `${label}: ${hoursMinutes(v[k])}${sfx}`)
              .concat([
                `Cardio ${hoursMinutes(wk ? r.c_min : r.pw_min)}${sfx}: easy ${num(r.easy_pct, 0)}%, moderate ${num(r.mod_pct, 0)}%, hard ${num(r.hard_pct, 0)}%`,
                `Interval sessions: ${num(wk ? r.intervals : r.pw_intervals, wk ? 0 : 1)}${sfx}`,
              ])
          : ['No cardio workouts'];
      if (+r.s_min > 0) lines.push(`Sport, not in the bars: ${hoursMinutes(wk ? r.s_min : r.pw_s_min)}${sfx}`);
      if (!wk && +r.c_min > 0) lines.push(`In all: ${hoursMinutes(r.c_min)} of cardio over ${num(r.weeks, 1)} weeks`);
      const a = AW[String(r.period)];
      if (a && a.days > 0) lines.push(`Away ${num(a.days, 0)} day${a.days === 1 ? '' : 's'}${a.text ? `: ${a.text}` : ''}`);
      return { v, away: a, xl: periodLabel(per, r), muted: r.partial, tip: r.label + (r.partial ? ' (so far)' : ''), lines };
    }),
  });
});

dash.draw('ch_zn_share', (el) => {
  if (missing(el, ['zones_summary'])) return;
  const M = oldestFirst(
    zoneRows().filter((r) => r.kind === 'month' && +r.c_min >= 120 && isNumber(r.easy_pct)),
    'period',
  ).map((r) => ({ x: parseDate(`${r.period}-01`), y: +r.easy_pct, r }));
  const line = M.flatMap((p, i) =>
    i && p.x - M[i - 1].x > 45 * DAY ? [{ x: new Date((+p.x + +M[i - 1].x) / 2), y: null }, p] : [p],
  );
  const pc = (v) => `${num(v, 0)}%`;
  lineChart(el, {
    height: 200,
    snap: 20,
    yFmt: pc,
    refs: [{ y: 80, label: '80% easy' }],
    empty: 'No month with 2 hours of cardio yet.',
    aria: words('activity.zones.share-aria'),
    series: [{ name: 'Easy share', pts: line, color: COLORS[0], fmt: pc }],
    points: [{ name: 'Easy share', pts: M, color: COLORS[0], r: 2.5, fmt: pc }],
    tipRow: (r) => [`Moderate ${pc(r.mod_pct)}, hard ${pc(r.hard_pct)}`, `Cardio ${hoursMinutes(r.pw_min)} a week`],
  });
});

dash.draw('t_zn_phase', (el) => {
  if (missing(el, ['zones_summary'], true)) return;
  const S = zoneRows();
  const yrs = newestFirst(
    S.filter((r) => r.kind === 'year'),
    'period',
  );
  const ph = S.filter((r) => r.kind === 'phase');
  el.replaceChildren(
    ...yrs.concat(ph).map((r) => {
      const tr = make('tr', r.kind === 'phase' ? 'hd-ref-row' : '');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, r.label + (r.partial && r.kind !== 'year' ? ' (so far)' : ''));
      const c = (f, t, cls) => addNumber(tr, 'zones_summary', f, w, t, cls);
      c('pw_min', hoursMinutes(r.pw_min));
      c('pw_z2', hoursMinutes(r.pw_z2));
      c('easy_pct', `${num(r.easy_pct, 0)}%`);
      c('mod_pct', `${num(r.mod_pct, 0)}%`);
      c('hard_pct', `${num(r.hard_pct, 0)}%`);
      c('pw_intervals', num(r.pw_intervals, 1), 'hd-lo');
      c('pw_mvpa_eq', num(r.pw_mvpa_eq, 0));
      c('pw_s_min', hoursMinutes(r.pw_s_min), 'hd-lo');
      c('pw_w_min', hoursMinutes(r.pw_w_min), 'hd-lo');
      return tr;
    }),
  );
});

const zoneBlocks = () => getRows('zones_dose');

dash.draw('t_zn_blocks', (el) => {
  if (missing(el, ['zones_dose'], true)) return;
  const B = newestFirst(
    zoneBlocks().filter((r) => r.kind === 'block'),
    'start',
  );
  el.replaceChildren(
    ...B.map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, longDate(r.start));
      const c = (f, d, cls) => addNumber(tr, 'zones_dose', f, w, isNumber(r[f]) ? num(r[f], d) : '—', cls);
      c('cardio_wk', 0);
      c('easy_wk', 0);
      c('z2_wk', 0);
      c('hard_wk', 0);
      c('intervals_wk', 1, 'hd-lo');
      c('vo2max', 1);
      c('rhr', 1);
      c('hrv', 1, 'hd-lo');
      c('hrr120', 1, 'hd-lo');
      return tr;
    }),
  );
});
