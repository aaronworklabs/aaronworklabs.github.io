// Food: what the day’s food goes with the next night.
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { addCell, addCellOf, chip, encodeValue, groupRow, liveText, make, mark, small } from '../../lib/dom.js';
import { tickFor } from '../../lib/effects.js';
import { groupedForest } from '../../lib/forest.js';
import { blank, num, signed } from '../../lib/format.js';
import { words } from '../../lib/text.js';
import { factorRow, leverNotes, nightsTip } from './common.js';

// ---------- Food and next-night recovery ----------

const FACTOR_GROUPS = [
  ['Calories, alcohol and caffeine', ['kcal500', 'drinks', 'caf100']],
  ['Macronutrients, same calories', ['protein30', 'carbs50', 'fat20', 'satfat10', 'sugars25']],
  ['Fiber and sodium', ['fiber10', 'sodium1']],
];

// The height that ends this chart level with the card beside it, when they sit side by side
function heightBeside(el) {
  const card = el.closest('.hd-card');
  const other = document.getElementById('fe-contrast');
  const [here, there] = [card.getBoundingClientRect(), other.getBoundingClientRect()];
  if (!there.height || Math.abs(here.top - there.top) > 4) return 0;
  const padding = (box) => parseFloat(window.getComputedStyle(box).paddingBottom) || 0;
  const target = other.lastElementChild.getBoundingClientRect().bottom - there.top + padding(other);
  return Math.max(0, target - (el.getBoundingClientRect().top - here.top) - padding(card));
}

dash.draw('ch_fe_forest', (el) => {
  if (missing(el, ['levers', 'food_drivers'])) return;
  const outcome = dash.picked('fe-outcome');
  const levers = getRows('levers').filter((r) => r.outcome === outcome);
  const caffeine = getRows('food_drivers').find((r) => r.id === `fd_caf100_${outcome}`); // only in the foods model
  const groups = FACTOR_GROUPS.map(([label, factors]) => ({
    label,
    rows: factors
      .map((factor) =>
        factor === 'caf100' ? caffeine && foodRow(caffeine) : leverRow(levers.find((r) => r.exposure === factor)),
      )
      .filter(Boolean),
  }));
  const { outcome_label: name, unit } = levers[0] || {};
  groupedForest(el, groups, {
    nights: true,
    aria: `Each food factor against that night's ${name || outcome}, turned so right is better, with 95% ranges and the nights behind each`,
    fmt: tickFor(unit),
    fitHeight: () => heightBeside(el),
  });
});

const leverRow = (r) => r && factorRow(r, r.exposure_label, { dose: r.unit_label, notes: leverNotes(r) });

const foodRow = (r) =>
  factorRow(r, r.food_label, {
    notes: [
      nightsTip(r.n_on, r.n),
      'From the specific-foods model: the other foods, calories, sodium, alcohol, lifting, sauna and weekends held level',
    ],
  });

// ---------- plain comparisons of the same nights ----------

const COMPARE_OUTCOMES = [
  ['hrv_ln', ''],
  ['lowest_hr', ''],
  ['total_min', ''],
  ['deep_min', ''],
  ['efficiency_pct', 'hd-lo'],
  ['readiness', ''],
];

const compareDec = (r) => Math.max(+r.dec || 0, 1);

const compareRead = (r) =>
  r.verdict === 'excludes zero' ? `Range excludes zero${r.direction ? `, ${r.direction}` : ''}` : 'No clear difference';

function compareRow(rows) {
  const first = rows.find((r) => r.outcome === 'hrv_ln') || rows[0];
  const where = `id=${encodeValue(first.id)}`;
  const tr = make('tr');
  const name = make('div', 'hd-tw', first.exposure_label);
  if (first.scope?.includes('Cronometer')) name.append(small(words('food.log.now-nights')));
  addCell(tr, name);
  const count = (field) => mark('food_contrasts', field, where, num(first[field], 0));
  addCellOf(tr, 'hd-r', count('n_exposed'), ' vs ', count('n_unexposed'));
  COMPARE_OUTCOMES.forEach(([outcome, className]) => {
    const r = rows.find((row) => row.outcome === outcome);
    const td = addCell(tr, '', `hd-r ${className}`.trim());
    if (r) td.replaceChildren(...difference(td, r));
  });
  return tr;
}

// The difference with its 95% range under it; bold when the range leaves out zero
function difference(td, r) {
  const show = (v) => signed(v, compareDec(r));
  td.classList.toggle('hd-strong', r.verdict === 'excludes zero');
  td.title = `${compareRead(r)}; ${num(r.n_exposed, 0)} nights with, ${num(r.n_unexposed, 0)} without`;
  return [
    mark('food_contrasts', 'effect', `id=${encodeValue(r.id)}`, show(r.effect), 'fe-v'),
    make('span', 'fe-ci', `${show(r.ci_lo)} to ${show(r.ci_hi)}`),
  ];
}

dash.draw('t_fe_contrast', (el) => {
  if (missing(el, ['food_contrasts'], true)) return;
  const groups = [
    ['nutrients', words('food.compare.nutrients')],
    ['habits', 'Drinks, caffeine and the eating window'],
  ];
  el.replaceChildren(
    ...groups.flatMap(([group, label]) => {
      const rows = d3.sort(
        getRows('food_contrasts').filter((r) => r.kind === 'contrast' && r.group === group),
        (r) => +r.order,
      );
      if (!rows.length) return [];
      return [
        groupRow(8, make('b', null, label)),
        ...d3.groups(rows, (r) => r.exposure).map(([, same]) => compareRow(same)),
      ];
    }),
  );
  if (!el.children.length) addCell(el.appendChild(make('tr')), 'Not enough nights on both sides yet.').colSpan = 8;
  setTimeout(() => dash.draw('ch_fe_forest'), 0); // its height follows this table's
});

// ---------- Every model estimate: full history, Cronometer nights and Oura alcohol tags ----------

const FE_WINDOW = {
  hist_model: words('food.window.all'),
  model: words('food.window.now'),
  tag_model: words('food.window.tags'),
};

const outcomeName = (r) =>
  r.outcome_unit && !String(r.outcome_label).includes(r.outcome_unit)
    ? `${r.outcome_label} (${r.outcome_unit})`
    : r.outcome_label;

const feDec = (r) => Math.max(+r.dec || 0, 1);

const effTd = (tr, r, k) => addCell(tr, blank(r[k]) ? '—' : signed(r[k], feDec(r)), 'hd-r');

const isClear = (r) => r.verdict === 'clear';

const feRead = (r) => {
  const dir = r.direction ? `, ${r.direction}` : '';
  if (r.verdict === 'no clear effect') return 'No clear effect';
  if (r.verdict === 'no clear difference') return 'No clear difference';
  if (r.verdict === 'excludes zero') return `Interval excludes zero${dir}`;
  return (isClear(r) ? 'Clear' : 'Suggestive') + dir;
};

const feTone = (r) => {
  if (r.verdict === 'no clear effect' || r.verdict === 'no clear difference') return 'neutral';
  if (r.verdict === 'excludes zero' || r.verdict === 'suggestive') return r.direction === 'worse' ? 'warn' : 'ok';
  return r.direction === 'worse' ? 'bad' : 'ok';
};

dash.draw('t_fe_model', (el) => {
  if (missing(el, ['food_effects'], true)) return;
  const order = ['hrv_ln', 'lowest_hr', 'total_min', 'deep_min', 'efficiency_pct', 'readiness'];
  const kinds = ['hist_model', 'model', 'tag_model'];
  const rows = getRows('food_effects')
    .filter((r) => kinds.includes(r.kind))
    .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || order.indexOf(a.outcome) - order.indexOf(b.outcome));
  el.replaceChildren(
    ...rows.map((r) => {
      const tr = make('tr');
      addCell(tr, FE_WINDOW[r.kind] || r.kind);
      addCell(tr, r.exposure_label);
      addCell(tr, r.unit_label);
      addCell(tr, outcomeName(r));
      effTd(tr, r, 'effect');
      effTd(tr, r, 'ci_lo');
      effTd(tr, r, 'ci_hi');
      addCell(tr, num(r.p, 3), 'hd-r');
      addCell(tr, num(r.q, 3), 'hd-r');
      addCell(tr, num(r.n, 0), 'hd-r');
      addCell(tr, chip(feRead(r), feTone(r)));
      return tr;
    }),
  );
});

// ---------- Foods the earlier reports flagged, re-tested ----------

const CLAIM = {
  holds: ['Holds', 'info'],
  'partly holds': ['Partly holds', 'info'],
  'weak support': ['Weak support', 'neutral'],
  'not confirmed': ['Not confirmed', 'neutral'],
  reversed: ['Reversed', 'warn'],
  'reversed (weak)': ['Reversed, weakly', 'warn'],
  'no earlier claim': ['New test', 'neutral'],
};

dash.draw('t_fd', (el) => {
  if (missing(el, ['food_drivers'], true)) return;
  const rows = getRows('food_drivers');
  const claims = d3.sort(
    rows.filter((r) => r.kind === 'claim'),
    (r) => +r.order,
  );
  el.replaceChildren(
    ...claims.flatMap((claim) => {
      const foods = claim.foods.split(',').map((food) => rows.find((r) => r.kind === 'food' && r.food === food.trim()));
      return [groupRow(4, claimHeading(claim)), ...foods.filter(Boolean).map(foodTested)];
    }),
  );
});

function claimHeading({ group_label: group, report, claim }) {
  const heading = make('div');
  heading.append(make('b', null, group), report ? small(report) : '', make('div', 'hd-tw fd-claim', claim));
  return heading;
}

function foodTested(r) {
  const tr = make('tr');
  addCell(tr, r.food_label);
  if (+r.n_on >= +r.n_nights) addCell(tr, 'a dose, every night', 'hd-r');
  else {
    const nights = mark('food_drivers', 'n_on', `id=${encodeValue(r.id)}`, num(r.n_on, 0));
    addCellOf(tr, 'hd-r', nights, small(`of ${num(r.n_nights, 0)}`));
  }
  addCell(tr, liveText(r.now, make('div', 'hd-tw')));
  addCell(tr, chip(...(CLAIM[r.verdict] || [r.verdict])));
  return tr;
}
