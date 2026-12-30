// Sleep: illustrative next-night associations from a supplied model.
import { dash } from '../../lib/dash.js';
import { byId, getRows, missing } from '../../lib/data.js';
import { addCell, addNumber, encodeValue, groupRow, make, mark, span, tile } from '../../lib/dom.js';
import { VERDICT, nightEffect, tickFor, unitNote, verdictClass } from '../../lib/effects.js';
import { groupedForest } from '../../lib/forest.js';
import { num, pText, signed } from '../../lib/format.js';

const leverRows = () => getRows('levers');

// Fixed examples prevent selecting the biggest observed estimates after the fact.
const EXAMPLES = [
  ['lv_bed_earlier_total_min', 'Bed an hour earlier', 'min of sleep'],
  ['lv_ride_hrv_ln', 'A ride that day', '% HRV'],
  ['lv_kcal500_hrv_ln', '500 extra calories', '% HRV'],
  ['lv_drinks_hrv_ln', 'Each drink (14 g)', '% HRV'],
];

export function associationLabel(r) {
  const complete = [r.ci_lo, r.ci_hi, r.n, r.effect, r.q].every(Number.isFinite);
  if (!complete || r.n <= 0 || r.ci_lo > r.effect || r.ci_hi < r.effect) return 'Incomplete estimate';
  const clear = (r.ci_lo > 0 || r.ci_hi < 0) && r.q >= 0 && r.q < 0.05 && r.verdict === 'clear';
  return clear ? 'Association' : 'Inconclusive';
}

dash.draw('lv_tiles', (el) => {
  if (missing(el, ['levers'], true)) return;
  const by = byId(leverRows());
  el.replaceChildren(
    ...EXAMPLES.map(([id, label, unit]) => {
      const r = by(id);
      const status = associationLabel(r);
      if (status === 'Incomplete estimate') return tile(label, '—', '', status);
      const marked = (field, value) => mark('levers', field, `id=${id}`, value);
      const suffix = r.unit === '%' ? '%' : ' min';
      return tile(
        `${label} · ${status}`,
        marked('effect', signed(r.effect, 1)),
        unit,
        span(
          '95% interval ',
          marked('ci_lo', signed(r.ci_lo, 1)),
          ' to ',
          marked('ci_hi', signed(r.ci_hi, 1)),
          suffix,
          ' · ',
          marked('n', num(r.n, 0)),
          ' nights · q ',
          marked('q', pText(r.q)),
        ),
      );
    }),
  );
});

const LEVER_GROUPS = [
  ['timing', 'Timing'],
  ['activity', 'Activity and heat'],
  ['food', 'Foods'],
  ['nutrient', 'Nutrients'],
  ['alcohol', 'Alcohol'],
];

const leverTip = (r) => [
  `${r.outcome_label}: ${nightEffect(r.effect, r.unit)} (95% ${nightEffect(r.ci_lo, r.unit)} to ${nightEffect(r.ci_hi, r.unit)})`,
  `p ${pText(r.p)}, q ${pText(r.q)}: ${VERDICT[r.verdict] || r.verdict}`,
  +r.n_off > 0 ? `${num(r.n_on, 0)} nights with it, ${num(r.n_off, 0)} without` : `${num(r.n, 0)} nights`,
  `${r.unit_label}; ${r.era}`,
];

dash.draw('lv_forest', (el) => {
  if (missing(el, ['levers'])) return;
  const o = dash.picked('lv-outcome');
  const all = dash.picked('lv-show') === 'all';
  const R = leverRows().filter((r) => r.outcome === o);
  const u = (R[0] || {}).unit;
  const groups = LEVER_GROUPS.map(([c, label]) => {
    const pool = R.filter((r) => r.cat === c);
    const short = !all && (c === 'food' || c === 'nutrient');
    const rs = (short ? pool.filter((r) => r.verdict !== 'no clear effect') : pool).sort((a, b) =>
      a.exposure_label.localeCompare(b.exposure_label, 'en'),
    );
    return {
      label: short ? `${label}: ${rs.length} of ${pool.length} with a signal` : label,
      rows: rs.map((r) => ({
        label: r.exposure_label,
        g: +r.gain,
        lo: +r.gain_lo,
        hi: +r.gain_hi,
        verdict: r.verdict,
        tip: leverTip(r),
      })),
    };
  });
  groupedForest(el, groups, {
    aria: `Change in ${(R[0] || {}).outcome_label || o} the next night for each lever, turned so that better is to the right, with 95% ranges`,
    fmt: tickFor(u),
    note: unitNote(u, o),
    empty: 'No estimates for this measure.',
  });
});

const LEVER_COLUMNS = [
  ['sleep', 2, ''],
  ['recovery', 2, ''],
  ['total_min', 0, ''],
  ['deep_min', 1, ''],
  ['rem_min', 1, 'hd-lo'],
  ['hrv_ln', 1, ''],
  ['lowest_hr', 2, ''],
  ['readiness', 1, 'hd-lo'],
];

dash.draw('t_lv_all', (el) => {
  if (missing(el, ['levers'], true)) return;
  const R = leverRows();
  const by = byId(R);
  const out = [];
  LEVER_GROUPS.forEach(([c, label]) => {
    const ex = [...new Set(R.filter((r) => r.cat === c).map((r) => r.exposure))];
    if (!ex.length) return;
    out.push(groupRow(LEVER_COLUMNS.length + 2, label));
    ex.sort((a, b) => a.localeCompare(b, 'en'));
    ex.forEach((e) => {
      const r0 = R.find((r) => r.exposure === e);
      const tr = make('tr');
      addCell(tr, r0.exposure_label);
      LEVER_COLUMNS.forEach(([o, d, cls]) => {
        const r = by(`lv_${e}_${o}`);
        if (!r.id) {
          addCell(tr, '—', `hd-r${cls ? ` ${cls}` : ''}`);
          return;
        }
        const td = addNumber(
          tr,
          'levers',
          'effect',
          `id=${encodeValue(r.id)}`,
          signed(r.effect, d) + (r.unit === '%' ? '%' : ''),
          [verdictClass(r), cls].filter(Boolean).join(' '),
        );
        td.title = `${num(r.n, 0)} nights, 95% ${nightEffect(r.ci_lo, r.unit)} to ${nightEffect(r.ci_hi, r.unit)}; ${VERDICT[r.verdict] || r.verdict}`;
      });
      const nr = by(`lv_${e}_total_min`).id ? by(`lv_${e}_total_min`) : r0;
      addNumber(
        tr,
        'levers',
        +nr.n_off > 0 ? 'n_on' : 'n',
        `id=${encodeValue(nr.id)}`,
        num(+nr.n_off > 0 ? nr.n_on : nr.n, 0),
        'hd-lo',
      );
      out.push(tr);
    });
  });
  el.replaceChildren(...out);
});
