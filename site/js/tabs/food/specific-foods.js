// Food: single foods and meal timing against the next night.
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { addCell, chip, encodeValue, liveText, make, mark } from '../../lib/dom.js';
import { VERDICT, factorText, tickFor } from '../../lib/effects.js';
import { groupedForest } from '../../lib/forest.js';
import { isNumber, num, signed } from '../../lib/format.js';
import { effectText, factorRow, leverNotes, nightsTip } from './common.js';

const MODELS = ['hi', 'mi', 'ci']; // the food logs: every year, MyFitnessPal, Cronometer
const LOG = { hi: 'all years', mi: 'MyFitnessPal years', ci: 'Cronometer' };

const foodItems = () => getRows('food_items');
const unitOf = (r) => (r.outcome === 'hrv_ln' ? '%' : r.outcome_unit);
const doseOf = (r) => (r.unit_label === 'yes vs no' ? '' : r.unit_label);

// ---------- a card for each food with a signal ----------

dash.draw('fi_notes', (el) => {
  if (missing(el, ['food_item_notes', 'food_items'], true)) return;
  const notes = d3.sort(
    getRows('food_item_notes'),
    (note) => +note.rank,
  );
  const signals = (note) =>
    foodItems().filter((r) => r.exposure === note.exposure && MODELS.includes(r.kind) && r.verdict !== 'no clear effect');
  const [loud, quiet] = [notes.filter((note) => signals(note).length), notes.filter((note) => !signals(note).length)];

  const cards = make('div', 'ex-grid');
  cards.append(...loud.map((note) => foodCard(signals(note))));
  el.replaceChildren(
    ...(loud.length ? [cards] : []),
    ...quiet.map((note) => liveText(note.text, make('p', 'fi-quiet'))),
  );
});

function foodCard(signals) {
  const [first] = signals;
  const card = make('div', 'ex-card');
  const heading = make('div', 'ex-h');
  heading.append(make('span', 'ex-t', first.exposure_label), directionChip(signals));
  const nights = d3.max(signals, (r) => +r.n_exposed || 0);
  const basis = [nights && `${num(nights, 0)} nights with it`, LOG[first.kind], doseOf(first)].filter(Boolean).join(', ');
  card.append(heading, make('p', 'ex-why', basis), effectList('p', 'ex-x', signals, ' · '));

  // the same nights compared without a model
  const plain = signals.map((r) => getRows('food_items').find((c) => c.id === `ct_${r.exposure}_${r.outcome}`)).filter(Boolean);
  if (!plain.length) return card;
  const agrees = plain.every((c) => c.effect > 0 === signals.find((r) => r.outcome === c.outcome).effect > 0);
  const line = effectList('p', 'ex-why', plain, ', ');
  line.prepend(agrees ? 'The plain comparison agrees: ' : 'The plain comparison points the other way: ');
  card.append(line);
  return card;
}

function directionChip(signals) {
  const strength = signals.some((r) => r.verdict === 'clear') ? 'Clear' : 'Suggestive';
  if (signals.every((r) => r.direction === 'worse')) return chip(`${strength}, worse`, strength === 'Clear' ? 'bad' : 'warn');
  if (signals.every((r) => r.direction !== 'worse')) return chip(`${strength}, better`, 'ok');
  return chip(strength, 'info');
}

function effectList(tag, className, rows, separator) {
  const line = make(tag, className);
  rows.forEach((r, i) => {
    const unit = unitOf(r) === '%' ? '%' : ` ${unitOf(r)}`;
    const effect = mark('food_items', 'effect', `id=${encodeValue(r.id)}`, signed(r.effect, 1) + unit);
    line.append(i ? separator : '', `${r.outcome_label} `, effect);
  });
  return line;
}

// ---------- every food and timing factor against one measure ----------

const TIMING_ITEMS = ['dinner10', 'caf_dinner', 'caf_after14'];
const TIMING_LEVERS = ['eat_earlier', 'caf_later'];
const IN_FACTOR_CHART = ['caf100', 'drinks']; // shown under "Food and next-night recovery" instead

dash.draw('fi_forest', (el) => {
  if (missing(el, ['food_drivers', 'food_items', 'levers'])) return;
  const outcome = dash.picked('fi-outcome');
  const drivers = getRows('food_drivers');
  const effectOf = (model, food) => drivers.find((r) => r.id === `${model}_${food}_${outcome}`);
  const claims = d3.sort(
    drivers.filter((r) => r.kind === 'claim'),
    (r) => +r.order,
  );
  const groups = [
    { label: 'Meal timing and caffeine timing', rows: [...timingItems(outcome), ...timingLevers(outcome)] },
    ...claims.map((claim) => ({
      label: claim.group_label,
      rows: claim.foods
        .split(',')
        .map((food) => food.trim())
        .filter((food) => effectOf('fd', food) && !IN_FACTOR_CHART.includes(food))
        .map((food) => foodRow(effectOf('fd', food), effectOf('fda', food) || {})),
    })),
  ];
  const { outcome_label: name, unit } = drivers.find((r) => r.kind === 'effect' && r.outcome === outcome) || {};
  groupedForest(el, groups, {
    nights: true,
    aria: `Each food and timing factor against ${name || outcome}, turned so right is better, with 95% ranges and the nights behind each`,
    fmt: tickFor(unit),
  });
});

const timingItems = (outcome) =>
  getRows('food_items')
    .filter((r) => TIMING_ITEMS.includes(r.exposure) && MODELS.includes(r.kind) && r.outcome === outcome)
    .map((r) => {
      const label = `${factorText(r)} (${r.kind === 'ci' ? 'Cronometer nights' : LOG[r.kind]})`;
      const notes = [nightsTip(r.n_exposed, r.n)];
      return factorRow({ ...r, unit: unitOf(r), ...turned(r) }, label, { nights: r.n_exposed, dose: doseOf(r), notes });
    });

const turned = ({ better, effect, ci_lo: lo, ci_hi: hi }) =>
  better === 'lower' ? { gain: -effect, gain_lo: -hi, gain_hi: -lo } : { gain: effect, gain_lo: lo, gain_hi: hi };

const timingLevers = (outcome) =>
  getRows('levers')
    .filter((r) => TIMING_LEVERS.includes(r.exposure) && r.outcome === outcome)
    .map((r) => factorRow(r, `${r.exposure_label} (Cronometer nights)`, { dose: r.unit_label, notes: leverNotes(r) }));

const foodRow = (joint, alone) =>
  factorRow(joint, joint.food_label, {
    notes: [
      `On its own (no other foods held): ${effectText(alone.effect, alone.unit)}, ${VERDICT[alone.verdict] || alone.verdict || '—'}`,
      nightsTip(joint.n_on, joint.n),
    ],
  });

// ---------- every estimate ----------

dash.draw('fi_table', (el) => {
  if (missing(el, ['food_items'], true)) return;
  const K = { hi: 'Model, all years', mi: 'Model, MyFitnessPal years', ci: 'Model, Cronometer', contrast: 'Plain comparison' };
  el.replaceChildren(
    ...foodItems().map((r) => {
      const tr = make('tr');
      addCell(tr, K[r.kind] || r.kind);
      addCell(tr, factorText(r));
      addCell(tr, r.unit_label || '—');
      addCell(tr, `${r.outcome_label} (${unitOf(r)})`);
      addCell(tr, signed(r.effect, 1), 'hd-r');
      addCell(tr, signed(r.ci_lo, 1), 'hd-r');
      addCell(tr, signed(r.ci_hi, 1), 'hd-r');
      addCell(tr, isNumber(r.p) ? num(r.p, 3) : '—', 'hd-r');
      addCell(tr, isNumber(r.q) ? num(r.q, 3) : '—', 'hd-r');
      addCell(tr, num(r.n, 0), 'hd-r');
      addCell(tr, isNumber(r.n_exposed) ? num(r.n_exposed, 0) : '—', 'hd-r');
      addCell(tr, r.verdict + (r.direction ? `, ${r.direction}` : ''));
      return tr;
    }),
  );
});
