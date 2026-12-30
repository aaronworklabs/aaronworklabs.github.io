// Food: fat by type, its sources, and labs after each stretch.
import { COLORS, GRAY, barChart } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { byId, getRows, missing, newestFirst, oldestFirst, resultNear, targetOf } from '../../lib/data.js';
import { addCell, addNumber, encodeValue, groupRow, make, mark, span, tile } from '../../lib/dom.js';
import { VERDICT, nightEffect, verdictClass } from '../../lib/effects.js';
import { isNumber, longDate, num, parseDate, signed } from '../../lib/format.js';
import { stackedBars } from '../../lib/stacked.js';
import { words } from '../../lib/text.js';

const fatRows = () => getRows('fat_mix');

dash.draw('fat_tiles', (el) => {
  if (missing(el, ['fat_mix'], true)) return;
  const by = byId(fatRows());
  const m = (f, id, d) => mark('fat_mix', f, `id=${id}`, num(by(id)[f], d));
  el.replaceChildren(
    tile(
      'Saturated fat, last 90 days',
      m('sfa_g', 'ph_last_90_days', 1),
      'g a day',
      span(m('sfa_pct_kcal', 'ph_last_90_days', 1), `% of calories; target under ${targetOf('satfat')} g`),
    ),
    tile(
      'Saturated fat, MFP logs',
      m('sfa_g', 'ph_mfp', 1),
      'g a day',
      span(m('sfa_pct_kcal', 'ph_mfp', 1), '% of calories'),
    ),
    tile(
      'Omega-6, Cronometer days',
      m('o6_g', 'ph_cronometer', 1),
      'g a day',
      span(
        'a floor; ',
        mark('fat_mix', 'share_pct', 'id=o6cat_seed', num(by('o6cat_seed').share_pct, 0)),
        '% from seed-oil foods',
      ),
    ),
    tile(
      'Seed-oil foods, last 90 days',
      m('seed_days_wk', 'ph_last_90_days', 1),
      'days a week',
      span('MyFitnessPal years ', m('seed_days_wk', 'ph_mfp', 1)),
    ),
  );
});

const fatKeys = () => [
  { k: 'sfa_g', label: 'Saturated', color: COLORS[1], op: 1 },
  { k: 'mufa_g', label: 'Monounsaturated', color: COLORS[0], op: 1 },
  { k: 'pufa_g', label: 'Polyunsaturated', color: COLORS[2], op: 1 },
  { k: 'unsplit_g', label: 'Not split by type', color: GRAY, op: 0.55 },
];

const monthLabel = (r) => d3.utcFormat('%b ’%y')(parseDate(`${r.period}-01`));

dash.draw('ch_fat', (el) => {
  if (missing(el, ['fat_mix'])) return;
  const M = oldestFirst(
    fatRows().filter((r) => r.kind === 'month'),
    'period',
  );
  const sw = M.findIndex((r) => r.source === 'Cronometer');
  stackedBars(el, {
    height: 240,
    keys: fatKeys(),
    yFmt: (v) => `${num(v, 0)} g`,
    marks: sw > 0 ? [{ i: sw, label: 'Cronometer from here' }] : [],
    aria: 'Grams of fat a day on logged days, each month, split into saturated, monounsaturated, polyunsaturated and fat the label does not split',
    data: M.map((r) => ({
      v: { sfa_g: +r.sfa_g || 0, mufa_g: +r.mufa_g || 0, pufa_g: +r.pufa_g || 0, unsplit_g: +r.unsplit_g || 0 },
      xl: monthLabel(r),
      muted: r.partial,
      tip: r.label + (r.partial ? ' (so far)' : ''),
      lines: [
        `Saturated ${num(r.sfa_g, 1)} g (${num(r.sfa_pct_kcal, 1)}% of calories)`,
        `Monounsaturated ${num(r.mufa_g, 1)} g, polyunsaturated ${num(r.pufa_g, 1)} g`,
        `Not split by type ${num(r.unsplit_g, 1)} g; ${num(r.split_pct, 0)}% of fat split`,
      ]
        .concat(isNumber(r.trans_g) ? [`Trans ${num(r.trans_g, 1)} g`] : [])
        .concat([`Total fat ${num(r.fat_g, 1)} g; ${num(r.days, 0)} logged days, ${r.source}`]),
    })),
  });
});

dash.draw('ch_fat_o6', (el) => {
  if (missing(el, ['fat_mix'])) return;
  const M = oldestFirst(
    fatRows().filter((r) => r.kind === 'month' && isNumber(r.o6_g)),
    'period',
  );
  barChart(el, {
    height: 150,
    name: 'Omega-6',
    yFmt: (v) => `${num(v, 0)} g`,
    empty: 'No Cronometer months yet.',
    color: COLORS[2],
    aria: 'Omega-6 grams a day on logged Cronometer days, each month',
    data: M.map((r) => ({
      y: +r.o6_g,
      xl: monthLabel(r),
      muted: r.partial,
      tip: r.label + (r.partial ? ' (so far)' : ''),
      lines: [
        `Omega-6 ${num(r.o6_g, 1)} g a day`,
        `Omega-3 ${num(r.o3_g, 1)} g a day${words('food.omega3-note')}`,
        'Illustrative estimate · observation count unavailable',
      ],
    })),
  });
});

dash.draw('ch_fat_seed', (el) => {
  if (missing(el, ['fat_mix'])) return;
  const M = oldestFirst(
    fatRows().filter((r) => r.kind === 'month'),
    'period',
  );
  barChart(el, {
    height: 150,
    name: 'Days with seed-oil foods',
    yFmt: (v) => num(v, 0),
    color: COLORS[2],
    aria: 'Days a week with a food made with or fried in seed oil, each month',
    data: M.map((r) => ({
      y: +r.seed_days_wk || 0,
      xl: monthLabel(r),
      muted: r.partial,
      tip: r.label + (r.partial ? ' (so far)' : ''),
      lines: [`${num(r.seed_days_wk, 1)} days a week with a seed-oil food`, `${num(r.days, 0)} logged days, ${r.source}`],
    })),
  });
});

dash.draw('t_fat_src', (el) => {
  if (missing(el, ['fat_mix'], true)) return;
  const R = fatRows();
  const C = R.filter((r) => r.kind === 'o6_cat').sort((a, b) => +b.share_pct - +a.share_pct);
  const F = d3.sort(
    R.filter((r) => r.kind === 'o6_food'),
    (r) => +r.rank,
  );
  const CL = { seed: 'Seed-oil food', olive: 'Olive or avocado oil', other: 'Other food' };
  const out = [];
  out.push(groupRow(3, 'By kind'));
  C.forEach((r) => {
    const tr = make('tr');
    addCell(tr, r.label);
    const w = `id=${encodeValue(r.id)}`;
    addNumber(tr, 'fat_mix', 'o6_g', w, `${num(r.o6_g, 1)} g`);
    addNumber(tr, 'fat_mix', 'share_pct', w, `${num(r.share_pct, 0)}%`);
    out.push(tr);
  });
  out.push(groupRow(3, 'Top foods'));
  F.slice(0, 8).forEach((r) => {
    const tr = make('tr');
    const w = `id=${encodeValue(r.id)}`;
    const td = make('td');
    td.append(make('span', 'hd-tw', r.label), make('span', 'fat-k', CL[r.cat] || ''));
    tr.append(td);
    addNumber(tr, 'fat_mix', 'o6_g', w, `${num(r.o6_g, 2)} g`);
    addNumber(tr, 'fat_mix', 'share_pct', w, `${num(r.share_pct, 1)}%`);
    out.push(tr);
  });
  el.replaceChildren(...out);
});

const LIPID_COLUMNS = [
  ['Apolipoprotein B (ApoB)', 'hd-r'],
  ['LDL-Cholesterol', 'hd-r'],
  ['HDL-Cholesterol', 'hd-r hd-lo'],
  ['Triglycerides', 'hd-r hd-lo'],
];

dash.draw('t_fat_labs', (el) => {
  if (missing(el, ['fat_mix'], true)) return;
  const windows = fatRows().filter((r) => r.kind === 'window');
  el.replaceChildren(
    ...newestFirst(windows, 'draw_date').map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, longDate(r.draw_date));
      addNumber(tr, 'fat_mix', 'sfa_g', w, num(r.sfa_g, 1));
      addNumber(tr, 'fat_mix', 'sfa_pct_kcal', w, `${num(r.sfa_pct_kcal, 1)}%`);
      addNumber(tr, 'fat_mix', 'mufa_g', w, num(r.mufa_g, 1), 'hd-lo');
      addNumber(tr, 'fat_mix', 'pufa_g', w, num(r.pufa_g, 1), 'hd-lo');
      addNumber(tr, 'fat_mix', 'o6_g', w, num(r.o6_g, 1), 'hd-lo');
      LIPID_COLUMNS.forEach(([biomarker, className]) => addCell(tr, resultNear(biomarker, r.draw_date), className));
      return tr;
    }),
  );
});

const FAT_EFFECT_ROWS = [
  ['all_sfa', 'sfa10', 'Saturated fat +10 g, same calories', 'All years'],
  ['all_seed', 'seed_food', 'A seed-oil food that day', 'All years'],
  ['cr_types', 'sfa10', 'Saturated fat +10 g, other fats held', 'Cronometer'],
  ['cr_types', 'mufa10', 'Monounsaturated +10 g, other fats held', 'Cronometer'],
  ['cr_types', 'pufa10', 'Polyunsaturated +10 g, other fats held', 'Cronometer'],
  ['cr_o6', 'o6_5', 'Omega-6 +5 g, same calories', 'Cronometer'],
];

const FAT_EFFECT_OUTCOMES = [
  ['sleep', 2, ''],
  ['recovery', 2, ''],
  ['hrv_ln', 1, ''],
  ['deep_min', 1, ''],
  ['total_min', 0, ''],
  ['lowest_hr', 2, 'hd-lo'],
];

dash.draw('t_fat_fx', (el) => {
  if (missing(el, ['fat_mix'], true)) return;
  const by = byId(fatRows());
  el.replaceChildren(
    ...FAT_EFFECT_ROWS.map(([mid, e, label, era]) => {
      const tr = make('tr');
      addCell(tr, label);
      addCell(tr, era);
      FAT_EFFECT_OUTCOMES.forEach(([o, d, cls]) => {
        const r = by(`fx_${mid}_${e}_${o}`);
        if (!r.id) {
          addCell(tr, '—', `hd-r${cls ? ` ${cls}` : ''}`);
          return;
        }
        const td = addNumber(
          tr,
          'fat_mix',
          'effect',
          `id=${encodeValue(r.id)}`,
          signed(r.effect, d) + (r.unit === '%' ? '%' : ''),
          [verdictClass(r), cls].filter(Boolean).join(' '),
        );
        td.title = `95% ${nightEffect(r.ci_lo, r.unit)} to ${nightEffect(r.ci_hi, r.unit)}; ${VERDICT[r.verdict] || r.verdict}; ${num(r.n, 0)} nights`;
      });
      return tr;
    }),
  );
});
