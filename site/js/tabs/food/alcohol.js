// Food: drinks a week and what they do to the next night.
import { barChart } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { byId, getRows, missing, newestFirst, oldestFirst } from '../../lib/data.js';
import { addCell, addNumber, encodeValue, groupRow, make, mark, span, tile } from '../../lib/dom.js';
import { tickFor } from '../../lib/effects.js';
import { forestPlot } from '../../lib/forest.js';
import { isNumber, num, pText, periodLabel } from '../../lib/format.js';
import { words } from '../../lib/text.js';
import { effectText, effectTip } from './common.js';

const alcoholRows = () => getRows('alcohol_summary');

dash.draw('al_tiles', (el) => {
  if (missing(el, ['alcohol_summary'], true)) return;
  const by = byId(alcoholRows());
  const m = (f, id, d) => mark('alcohol_summary', f, `id=${id}`, num(by(id)[f], d));
  el.replaceChildren(
    tile(
      words('phase.now.from'),
      m('per_week', 'ph_now', 1),
      'drinks a week',
      span(m('ml_per_week', 'ph_now', 0), ' ml of pure alcohol a week'),
    ),
    tile(
      'Last 4 weeks',
      m('per_week', 'ph_last_4_weeks', 1),
      'drinks a week',
      span(m('ml_per_week', 'ph_last_4_weeks', 0), ' ml a week'),
    ),
    tile(
      `Days over 4 drinks ${words('phase.now.since')}`,
      m('heavy_days', 'ph_now', 0),
      'days',
      span(m('binge_days', 'ph_now', 0), ' of them 5 or more'),
    ),
    tile(
      'On a day you drink',
      m('per_drink_day', 'ph_now', 1),
      'drinks',
      span(
        m('drink_days', 'ph_now', 0),
        ' drinking days of ',
        m('logged_days', 'ph_now', 0),
        ' logged ',
        words('phase.now.since'),
      ),
    ),
  );
});

dash.draw('ch_al', (el) => {
  if (missing(el, ['alcohol_summary'])) return;
  const per = dash.picked('al-period');
  const ml = dash.picked('al-unit') === 'ml';
  const wk = per === 'week';
  let R = oldestFirst(
    alcoholRows().filter((r) => r.kind === per),
    'period',
  );
  if (wk) R = R.slice(-52);
  const yv = (r) => (wk ? (ml ? +r.ml : +r.drinks) : ml ? +r.ml_per_week : +r.per_week) || 0;
  barChart(el, {
    height: 220,
    name: ml ? 'ml of pure alcohol' : 'Standard drinks',
    yFmt: (v) => num(v, Number.isInteger(v) ? 0 : 1),
    aria: `Alcohol ${ml ? 'in ml of pure alcohol' : 'in US standard drinks'}, ${wk ? 'each week over the last 52 weeks' : `a week on average, by ${per}`}`,
    data: R.map((r) => ({
      y: yv(r),
      xl: periodLabel(per, r),
      muted: r.partial || +r.coverage_pct < 70,
      tip: r.label + (r.partial ? ' (so far)' : ''),
      lines: wk
        ? [
            `${num(r.drinks, 1)} drinks, ${num(r.ml, 0)} ml of pure alcohol`,
            `${num(r.drink_days, 0)} drinking days; most in a day ${num(r.max_drinks, 1)}`,
            `${num(r.logged_days, 0)} of ${num(r.days, 0)} days logged`,
          ]
        : [
            `${num(r.per_week, 1)} drinks a week (${num(r.ml_per_week, 0)} ml)`,
            `In all ${num(r.drinks, 1)} drinks, ${num(r.ml, 0)} ml`,
            `${num(r.drink_days, 0)} drinking days, ${num(r.heavy_days, 0)} over 4 drinks`,
            `${num(r.logged_days, 0)} of ${num(r.days, 0)} days logged`,
          ],
    })),
  });
});

const alcoholEffects = () => getRows('alcohol_dose');

const DRINK_BANDS = [
  ['b1', 'Half to 1 drink'],
  ['b2', '1-2 drinks'],
  ['b3', '2-3 drinks'],
  ['b4', '3-4 drinks'],
  ['b5', 'More than 4 drinks'],
];

dash.draw('al_forest', (el) => {
  if (missing(el, ['alcohol_dose'])) return;
  const o = dash.picked('al-outcome');
  const n = dash.picked('al-night');
  const by = byId(alcoholEffects());
  const head = by(`al_${n}_${o}_b1`);
  const rows = DRINK_BANDS.map(([b, label]) => ({ r: by(`al_${n}_${o}_${b}`), label }))
    .filter((x) => isNumber(x.r.effect))
    .map(({ r, label }) => ({
      label,
      effect: +r.effect,
      ci_lo: +r.ci_lo,
      ci_hi: +r.ci_hi,
      verdict: r.verdict,
      tip: effectTip(r).concat([`${num(r.n_band, 0)} nights after a day in this band, against nights without alcohol`]),
    }));
  forestPlot(el, rows, {
    aria: `Change in ${head.outcome_label || o} on the ${n === 'night2' ? 'second' : 'next'} night, by drinks that day, with 95% intervals`,
    fmt: tickFor(head.unit),
    empty: 'No estimates for this outcome.',
  });
});

const AMOUNT_COLUMNS = [
  ['per_week', 1],
  ['dd_per_week', 1],
  ['per_drink_day', 1],
  ['heavy_days', 0],
  ['heavy_share_pct', '%', 'hd-lo'],
  ['ml_per_week', 0, 'hd-lo'],
  ['max_drinks', 1, 'hd-lo'],
];

dash.draw('t_al_year', (el) => {
  if (missing(el, ['alcohol_summary'], true)) return;
  const ofKind = (kind) =>
    newestFirst(
      alcoholRows().filter((r) => r.kind === kind),
      'period',
    );
  const phases = ['ph_before', 'ph_now', 'ph_last_12_weeks', 'ph_last_4_weeks'].map(byId(alcoholRows()));
  const groups = [
    ['By year', ofKind('year')],
    ['By half-year', ofKind('half')],
    ['By life phase', phases.filter((r) => r.id)],
  ];
  el.replaceChildren(...groups.flatMap(([label, rows]) => [groupRow(8, label), ...rows.map(amountRow)]));
});

function amountRow(r) {
  const tr = make('tr');
  addCell(tr, r.label);
  AMOUNT_COLUMNS.forEach(([field, format, className]) => {
    const text = format !== '%' ? num(r[field], format) : isNumber(r[field]) ? `${num(r[field], 0)}%` : '—';
    addNumber(tr, 'alcohol_summary', field, `id=${encodeValue(r.id)}`, text, className);
  });
  return tr;
}

const DRINK_OUTCOMES = [
  ['hrv_ln', 'HRV'],
  ['lowest_hr', 'Lowest night HR'],
  ['readiness', 'Readiness'],
  ['resp_rate', 'Breathing rate'],
  ['temp_f', 'Skin temperature'],
  ['total_min', 'Total sleep'],
  ['deep_min', 'Deep sleep'],
  ['rem_min', 'REM sleep'],
  ['efficiency_pct', 'Sleep efficiency'],
];

dash.draw('t_al_dose', (el) => {
  if (missing(el, ['alcohol_dose'], true)) return;
  const by = byId(alcoholEffects());
  const out = [];
  [
    ['night1', 'Next'],
    ['night2', 'Second'],
  ].forEach(([n, nl]) =>
    DRINK_OUTCOMES.forEach(([o, ol]) => {
      const tr = make('tr', n === 'night2' ? 'hd-ref-row' : '');
      addCell(tr, nl);
      addCell(tr, ol);
      DRINK_BANDS.forEach(([b]) => {
        const r = by(`al_${n}_${o}_${b}`);
        if (!r.id) {
          addCell(tr, '—', 'hd-r');
          return;
        }
        const td = addNumber(
          tr,
          'alcohol_dose',
          'effect',
          `id=${encodeValue(r.id)}`,
          effectText(r.effect, r.unit),
          r.verdict === 'clear' ? 'hd-strong' : '',
        );
        td.title = `95% ${effectText(r.ci_lo, r.unit)} to ${effectText(r.ci_hi, r.unit)}; q ${pText(r.q)}`;
      });
      out.push(tr);
    }),
  );
  el.replaceChildren(...out);
});
