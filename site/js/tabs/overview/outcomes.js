// Overview: outcomes over the standard windows, muscle growth and nutrition goals.
import { dash } from '../../lib/dash.js';
import { assess, missing } from '../../lib/data.js';
import { addCell, addCellOf, chip, encodeValue, liveText, make, mark, small } from '../../lib/dom.js';
import { clockTime, hoursMinutes, isNumber, longDate, num, signed } from '../../lib/format.js';
import { assessOf } from './common.js';

// ---------- Outcomes in the standard windows ----------

const MEASURE_GROUPS = [
  ['Fitness', ['m_lhr', 'm_rhr', 'm_hrv', 'm_hrr', 'm_vo2']],
  [
    'Training dose',
    [
      'm_mvpa',
      'm_cardio_min',
      'm_lift_min',
      'm_sets_sets',
      'm_sets_arms',
      'm_sets_legs',
      'm_sets_back',
      'm_sets_chest',
      'm_sets_shoulders',
    ],
  ],
  ['Daily life and sleep', ['m_steps', 'm_sleep', 'm_bed', 'm_bedsd', 'm_ready']],
  ['Food and weight', ['m_sfa', 'm_fiber', 'm_sodium', 'm_protein', 'm_kcal', 'm_weight']],
];

const measureText = (r, f) => {
  const v = r[f];
  if (!isNumber(v)) return '—';
  return r.fmt === 'hm' ? hoursMinutes(v) : r.fmt === 'clock' ? clockTime(v) : num(v, +r.dec || 0);
};

const CHANGE_TONE = { worse: 'bad', better: 'ok', same: 'neutral' };

dash.draw('t_ov_measures', (el) => {
  if (missing(el, ['assessments'], true)) return;
  const out = [];
  MEASURE_GROUPS.forEach(([g, ids]) => {
    const gh = make('tr', 'hd-grp');
    const th = make('td', null, g);
    th.colSpan = 8;
    gh.append(th);
    out.push(gh);
    ids
      .map(assess)
      .filter((r) => r.id)
      .forEach((r) => {
        const tr = make('tr');
        const w = `id=${encodeValue(r.id)}`;
        const name = make('div', 'hd-tw');
        name.append(r.label + (r.unit && r.unit !== 'clock' ? ` (${r.unit})` : ''));
        if (r.note) name.append(make('span', 'fat-k', r.note));
        addCell(tr, name);
        ['l4w', 'p12w', 'y1', 'phase_now', 'phase_before'].forEach((f, i) => {
          const td = addCellOf(tr, `hd-r${i >= 3 ? ' hd-lo' : ''}`, mark('assessments', f, w, measureText(r, f)));
          if (i < 3 && isNumber(r[`n_${f}`]) && +r[`n_${f}`] > 0 && +r[`n_${f}`] < 8 && r.id.indexOf('m_sets') !== 0)
            td.append(small(num(r[`n_${f}`], 0) + (r.id === 'm_hrr' ? ' sessions' : ' readings')));
        });
        const gtxt = !isNumber(r.gate)
          ? ''
          : r.fmt === 'clock'
            ? hoursMinutes(+r.gate * 60)
            : r.fmt === 'hm'
              ? hoursMinutes(+r.gate)
              : num(r.gate, +r.dec >= 2 ? 2 : +r.dec || (+r.gate < 10 ? 1 : 0));
        const cell = addCellOf(tr, null);
        if (r.vs_y1 && r.vs_y1 !== 'no data') {
          cell.append(chip(r.vs_y1 === 'same' ? 'within noise' : r.vs_y1, CHANGE_TONE[r.vs_y1]));
          if (r.chip_basis) cell.append(small(`16 weeks: ${measureText(r, 'l16w')} vs ${measureText(r, 'y1_16w')}`));
          if (gtxt) cell.append(small(`noise ± ${gtxt}${r.gate_src === 'ours' ? ' (ours)' : ''}`));
        } else cell.textContent = '—';
        out.push(tr);
      });
  });
  el.replaceChildren(...out);
});

// ---------- Muscle growth and body composition ----------

dash.draw('t_ov_lean', (el) => {
  if (missing(el, ['assessments'], true)) return;
  el.replaceChildren(
    ...['l_lean', 'l_arms', 'l_legs', 'l_trunk']
      .map(assess)
      .filter((r) => r.id)
      .map((r) => {
        const tr = make('tr');
        const w = `id=${encodeValue(r.id)}`;
        addCell(tr, r.label);
        addCellOf(
          tr,
          'hd-r',
          mark('assessments', 'trend_now', w, num(r.trend_now, 1)),
          small(`95% ±${num(r.ci95, 1)}`),
        );
        addCellOf(tr, 'hd-r', mark('assessments', 'd_1y', w, signed(r.d_1y, 1)));
        addCellOf(tr, 'hd-r', mark('assessments', 'peak', w, num(r.peak, 1)), small(longDate(r.peak_date)));
        addCellOf(
          tr,
          'hd-r hd-lo',
          mark('assessments', 'best_norm', w, num(r.best_norm, 1)),
          small(`${longDate(r.best_norm_date)}, machine ${r.best_norm_scanner}`),
        );
        addCellOf(
          tr,
          'hd-r hd-lo',
          r.disputed ? 'Withheld' : mark('assessments', 'best_rep', w, num(r.best_rep, 1)),
          r.disputed ? '' : small(`${longDate(r.best_rep_date)}, machine ${r.best_rep_scanner}`),
        );
        addCellOf(
          tr,
          'hd-r',
          r.disputed ? 'Disputed' : mark('assessments', 'latest_rep', w, num(r.latest_rep, 1)),
          ' / ',
          mark('assessments', 'latest_norm', w, num(r.latest_norm, 1)),
          small(`${longDate(r.latest_date)}, machine ${r.latest_scanner}`),
        );
        addCellOf(tr, 'hd-r hd-lo', mark('assessments', 'lsc', w, `±${num(r.lsc, 1)}`));
        addCell(tr, chip(r.verdict, r.verdict === 'growth' ? 'ok' : r.verdict === 'decline' ? 'bad' : 'neutral'));
        return tr;
      }),
  );
});

dash.draw('t_ov_lifts', (el) => {
  if (missing(el, ['assessments'], true)) return;
  const rows = assessOf('strength')
    .filter((r) => r.id !== 's_summary' && isNumber(r.e1rm_l12w))
    .sort((a, b) => (+b.pct_best || 0) - (+a.pct_best || 0));
  el.replaceChildren(
    ...rows.map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, r.label);
      ['e1rm_l12w', 'e1rm_y1', 'e1rm_best'].forEach((f) =>
        addCellOf(tr, 'hd-r', mark('assessments', f, w, isNumber(r[f]) ? num(r[f], 0) : '—')),
      );
      addCellOf(tr, 'hd-r', mark('assessments', 'pct_best', w, `${num(r.pct_best, 0)}%`));
      addCell(tr, chip(r.state, r.state === 'up' ? 'ok' : r.state === 'down' ? 'bad' : 'neutral'));
      return tr;
    }),
  );
});

// ---------- Nutrition against your goals ----------

const GOAL_LABEL = { off: 'off target', near: 'near', ok: 'on target', unknown: 'not measurable' };

const GOAL_TONE = { off: 'bad', near: 'warn', ok: 'ok', unknown: 'neutral' };

dash.draw('t_ov_goals', (el) => {
  if (missing(el, ['assessments'], true)) return;
  el.replaceChildren(
    ...assessOf('goal').map((r) => {
      const tr = make('tr');
      addCell(tr, r.nutrient);
      addCell(tr, liveText(r.now, make('span')), 'hd-r');
      addCell(tr, r.target, 'hd-lo');
      const source = { g_0: 'protein_g_kg', g_1: 'satfat_g', g_2: 'fiber_g', g_3: 'sodium_mg', g_4: 'kcal' }[r.id];
      addCell(tr, source ? 'nutrition_daily.' + source : '—');
      addCell(tr, chip(GOAL_LABEL[r.status] || r.status, GOAL_TONE[r.status]));
      addCell(tr, r.id === 'g_4' ? 'Illustrative energy target' : 'Complete logs only', 'hd-lo');
      return tr;
    }),
  );
});
