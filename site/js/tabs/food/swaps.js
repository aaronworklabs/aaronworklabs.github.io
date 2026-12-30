// Food: where saturated fat, sodium and fiber come from, and swaps.
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { addCell, addNumber, encodeValue, make, mark, tile } from '../../lib/dom.js';
import { isNumber, num } from '../../lib/format.js';
import { nutritionStatus } from './coverage.js';

const nutrientRows = () => getRows('nutrient_sources');

dash.draw('sw_tiles', (el) => {
  if (missing(el, ['nutrient_sources'], true)) return;
  const current = nutrientRows().find((r) => r.id === 'sum_l4w');
  const metrics = [
    ['Saturated fat', 'satfat', 'sfa_g', 1, 'g'],
    ['Sodium', 'sodium', 'sodium_mg', 0, 'mg'],
    ['Fiber', 'fiber', 'fiber_g', 1, 'g'],
    ['Protein', 'protein_kg', 'protein_g_kg', 2, 'g/kg'],
  ];
  el.replaceChildren(
    ...metrics.map(([label, id, field, decimals, unit]) =>
      tile(
        `${label}, last 28 days`,
        mark('nutrient_sources', field, 'id=sum_l4w', num(current?.[field], decimals)),
        `${unit} a day`,
        nutritionStatus(id),
      ),
    ),
  );
});

const NUTRIENT = { sfa: ['Saturated fat', 'g', 1], na: ['Sodium', 'mg', 0], fib: ['Fiber', 'g', 1] };

dash.draw('t_swaps', (el) => {
  if (missing(el, ['nutrient_sources'], true)) return;
  const k = dash.picked('sw-nut');
  const [, unit, d] = NUTRIENT[k];
  const sign = k === 'fib' ? '+' : '−';
  const R = nutrientRows()
    .filter((r) => r.kind === 'swap' && r.nutrient === k)
    .sort((a, b) => a.habit.localeCompare(b.habit, 'en'));
  const out = R.map((r) => {
    const tr = make('tr');
    const w = `id=${encodeValue(r.id)}`;
    addCell(tr, r.habit);
    addCell(tr, r.current);
    addCell(tr, r.alternative);
    addNumber(tr, 'nutrient_sources', 'per_day', w, `${sign + num(r.per_day, d)} ${unit}`);
    addNumber(tr, 'nutrient_sources', 'per_use', w, `${sign + num(r.per_use, d)} ${unit}`, 'hd-lo');
    addCell(tr, r.basis + (r.note ? `. ${r.note}` : ''), 'hd-lo');
    return tr;
  });
  el.replaceChildren(...out);
});

dash.draw('t_src_cat', (el) => {
  if (missing(el, ['nutrient_sources'], true)) return;
  const k = dash.picked('sw-nut');
  const [, unit, d] = NUTRIENT[k];
  const R = d3
    .sort(
      nutrientRows().filter((r) => r.kind === 'cat' && r.nutrient === k),
      (r) => +r.rank,
    )
    .slice(0, 9);
  el.replaceChildren(
    ...R.map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, r.label);
      addNumber(tr, 'nutrient_sources', 'per_day', w, `${num(r.per_day, d === 0 ? 0 : 1)} ${unit}`);
      addNumber(tr, 'nutrient_sources', 'share_pct', w, `${num(r.share_pct, 0)}%`);
      addNumber(tr, 'nutrient_sources', 'days_wk', w, num(r.days_wk, 1), 'hd-lo');
      const td = make('td', 'hd-lo');
      td.append(make('span', 'hd-tw', r.top_foods));
      tr.append(td);
      return tr;
    }),
  );
});

dash.draw('t_src_freq', (el) => {
  if (missing(el, ['nutrient_sources'], true)) return;
  const k = dash.picked('sw-nut');
  const R = nutrientRows();
  const cats = d3
    .sort(
      R.filter((r) => r.kind === 'cat' && r.nutrient === k),
      (r) => +r.rank,
    )
    .slice(0, 9)
    .map((r) => r.cat);
  el.replaceChildren(
    ...cats.map((c) => {
      const r = R.find((x) => x.id === `freq_${c}`) || {};
      const tr = make('tr');
      const w = `id=${encodeValue(`freq_${c}`)}`;
      addCell(tr, r.label || c);
      addNumber(tr, 'nutrient_sources', 'wk_measured', w, num(r.wk_measured, 1));
      addNumber(tr, 'nutrient_sources', 'wk_p12w', w, num(r.wk_p12w, 1));
      const td = addNumber(tr, 'nutrient_sources', 'wk_l4w', w, num(r.wk_l4w, 1));
      if (isNumber(r.change) && Math.abs(+r.change) >= 0.7) td.classList.add('hd-strong');
      return tr;
    }),
  );
});
