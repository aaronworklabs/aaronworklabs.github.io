// Training: weekly sets and sessions, the main lifts and the latest sessions.
import { REFERENCE, barChart, lineChart, pointsOf, rollingMean } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing, targetLine } from '../../lib/data.js';
import { addCell, make } from '../../lib/dom.js';
import { DAY, isoDate, longDate, num, shortDate, today } from '../../lib/format.js';

// ---------- weekly sets and sessions ----------

// Up to 26 weeks draw as bars, longer ranges as weekly dots with an 8-week mean.
// o: { name, aria, refs, extra(row): more tooltip lines }
function weeklyChart(el, field, o) {
  if (missing(el, ['training_weekly'], true)) return;
  const weeks = +dash.picked('rng-training');
  const all = getRows('training_weekly');
  const rows = weeks ? all.slice(-weeks) : all;
  const extra = o.extra || (() => []);
  const common = { height: 190, refs: o.refs, yFmt: d3.format('~d') };

  if (rows.length <= 26) {
    barChart(el, {
      ...common,
      name: o.name,
      aria: `${o.aria}, last ${rows.length} weeks`,
      data: rows.map((r) => ({
        y: +r[field],
        xl: shortDate(r.week),
        tip: `Week of ${longDate(r.week)}`,
        lines: [`${o.name}: ${r[field]}`, `Sessions: ${r.sessions}`, ...extra(r)],
      })),
    });
    return;
  }
  const points = pointsOf(rows, field, 'week');
  lineChart(el, {
    ...common,
    aria: `${o.aria}, ${weeks ? 'last year' : `since ${longDate(rows[0].week)}`}`,
    snap: 4,
    y0: true,
    points: [{ name: `${o.name} (week)`, r: 2, pts: points }],
    series: [{ name: '8-week mean', pts: rollingMean(points, 56, 4) }],
    tipFmt: (v) => num(v, 1),
    tipRow: (r) => [`Week of ${longDate(r.week)}: ${r[field]}`, `Sessions: ${r.sessions}`, ...extra(r)],
  });
}

const sets = (target) => `${target} sets`;

dash.draw('ch_tr_total', (el) =>
  weeklyChart(el, 'sets_total', {
    name: 'Working sets',
    aria: 'Working sets per week with the target line',
    refs: targetLine('training_volume', sets),
  }),
);

dash.draw('ch_tr_legs', (el) =>
  weeklyChart(el, 'sets_legs', {
    name: 'Leg sets',
    aria: 'Leg sets per week with the target line',
    refs: targetLine('legs', sets),
    extra: (r) => [`Leg sessions: ${r.leg_sessions}`, `Heavy compound: ${r.sets_legs_heavy}`],
  }),
);

dash.draw('ch_tr_arms', (el) =>
  weeklyChart(el, 'sets_arms', {
    name: 'Direct arm sets',
    aria: 'Direct arm sets per week with the target line',
    refs: targetLine('arms', sets),
  }),
);

dash.draw('ch_tr_sessions', (el) => {
  const least = getRows('protocols').find((r) => r.id === 'training_volume')?.min_sessions;
  weeklyChart(el, 'sessions', {
    name: 'Sessions',
    aria: 'Sessions per week',
    refs: least ? [{ y: least, label: `${least} sessions` }] : [],
    extra: (r) => [`Training days: ${r.train_days}`],
  });
});

// ---------- one lift over time ----------

dash.draw('ch_tr_lift', (el) => {
  if (missing(el, ['training_lifts'], true)) return;
  const lift = dash.picked('tr-lift');
  const days = +dash.picked('tr-since');
  const since = days ? isoDate(today() - days * DAY) : '';
  const rows = getRows('training_lifts').filter((r) => r.lift === lift && r.date >= since);
  lineChart(el, {
    height: 230,
    aria: `${lift}: top-set e1RM and top-set weight per session`,
    empty: 'No sessions of this lift in the range.',
    snap: 20,
    yFmt: d3.format('~d'),
    series: [{ name: 'Top-set e1RM', color: REFERENCE, pts: pointsOf(rows, 'e1rm_top_lb').filter((p) => p.y !== null) }],
    points: [{ name: 'Top-set weight', hollow: true, r: 3, pts: pointsOf(rows, 'top_weight_lb') }],
    tipFmt: (v) => `${num(v, 1)} lb`,
    tipRow: (r) =>
      [
        `Sets: ${r.work}`,
        r.stagnant && `Stagnation flag: same top set ×${r.same_top_streak}`,
        r.travel && 'Travel session',
      ].filter(Boolean),
  });
});

// ---------- the latest sessions ----------

dash.draw('t_recent', (el) => {
  if (missing(el, ['training_recent'], true)) return;
  el.replaceChildren(
    ...getRows('training_recent').map((r) => {
      const tr = make('tr');
      addCell(tr, longDate(r.workout_date));
      addCell(tr, r.workout_title + (r.travel ? ' (travel)' : ''));
      ['n_working_sets', 'sets_legs', 'sets_arms', 'sets_trunk', 'volume_lb'].forEach((f) => addCell(tr, num(r[f], 0), 'hd-r'));
      addCell(tr, r.exercises);
      return tr;
    }),
  );
});
