// Lab numbers: each marker's latest result against the one before, and the days before the last two draws.
import { dash } from '../lib/dash.js';
import { oldestFirst } from '../lib/data.js';
import { isNumber, num, numberOrNull } from '../lib/format.js';
import { words } from '../lib/text.js';

const drawsOf = (labs, biomarker) =>
  oldestFirst(
    labs.filter((r) => r.biomarker === biomarker),
    'date',
  );
const withNumbers = (draws) => draws.filter((r) => isNumber(r.value));
const changePct = (last, previous) => (last && +previous?.value ? (100 * (last.value - previous.value)) / previous.value : null);

// Every priority marker, in the order of lab_rcv: the latest result, the one before, and whether the change
// beats the reference change value (RCV), the swing two draws can show with nothing really changing.
dash.calc('lab_priority', {
  inputs: ['labs', 'lab_rcv'],
  fn: (labs, markers) =>
    markers.map((m) => {
      const draws = drawsOf(labs, m.biomarker);
      const newest = draws.at(-1);
      const [last, previous] = [withNumbers(draws).at(-1), withNumbers(draws).at(-2)];
      const change = changePct(last, previous);
      const rcv = numberOrNull(m.rcv_pct);
      return {
        biomarker: m.biomarker,
        label: m.label || m.biomarker,
        group: m.group,
        units: newest?.units || '',
        latest: last ? +last.value : null,
        latest_text: newest ? newest.value_text : 'not in panel',
        latest_date: newest?.date || null,
        previous: previous ? +previous.value : null,
        previous_date: previous?.date || null,
        change_pct: change,
        rcv_pct: rcv,
        beats: change !== null && rcv !== null && Math.abs(change) > rcv,
        status_label: newest ? newest.status_label : 'Not measured',
        tone: newest?.tone || 'neutral',
        note: newest?.note || m.note || '',
      };
    }),
});

// The key markers, for the overview and the notes: the latest result in words. The sample lists [id, biomarker] pairs.
dash.calc('lab_view', {
  inputs: ['labs', 'lab_rcv'],
  fn: (labs, markers) =>
    words('labs.key').map(([id, biomarker]) => {
      const draws = withNumbers(drawsOf(labs, biomarker));
      const last = draws.at(-1);
      const rcv = numberOrNull(markers.find((m) => m.biomarker === biomarker)?.rcv_pct);
      return {
        id,
        biomarker,
        latest: last ? +last.value : null,
        latest_date: last?.date || null,
        units: last?.units || '',
        rcv_pct: rcv,
        rank_text: rankText(draws),
        change_text: changeText(draws, rcv),
      };
    }),
});

function rankText(draws) {
  if (draws.length < 2) return draws.length ? 'your only draw' : 'not measured yet';
  const latest = +draws.at(-1).value;
  const [lowest, highest] = d3.extent(draws, (r) => +r.value);
  if (latest === lowest) return `the lowest of your ${draws.length} draws`;
  if (latest === highest) return `the highest of your ${draws.length} draws`;
  return `between your other ${draws.length - 1} draws`;
}

function changeText(draws, rcv) {
  const change = changePct(draws.at(-1), draws.at(-2));
  if (change === null) return draws.length ? 'one draw so far' : 'not measured yet';
  if (Math.round(change) === 0) return 'unchanged from the draw before';
  const swing =
    rcv === null
      ? 'with no reference swing on file'
      : Math.abs(change) > rcv
        ? 'past its normal swing'
        : 'inside its normal swing';
  return `${change < 0 ? 'down' : 'up'} ${num(Math.abs(change), 0)}% from the draw before, ${swing}`;
}

// Diet and lifestyle before the last two draws (means over the 90 days before each) and the change between them.
// format: how many decimals, 'clock' or 'hm' (hours and minutes)
const BEFORE_DRAWS = [
  ['satfat_g', 'Saturated fat, g/day', 1],
  ['fiber_g', 'Fiber, g/day', 1],
  ['carbs_g', 'Carbs, g/day', 0],
  ['sugars_g', 'Sugars, g/day', 0],
  ['alcohol_g', 'Alcohol, g/day', 1],
  ['kcal', 'Energy, kcal/day', 0],
  ['protein_g', 'Protein, g/day', 0],
  ['last_food_h', 'Last food (clock)', 'clock'],
  ['sleep_min', 'Sleep per night', 'hm'],
  ['sets_wk', 'Working sets per week', 1],
  ['sauna_wk', 'Sauna sessions per week', 1],
  ['steps', 'Steps (Watch)', 0],
  ['weight_trend', 'Weight trend, lb', 1],
  ['eve_last_food_h', 'Evening before: last food (clock)', 'clock'],
  ['eve_last_protein_h', words('labs.before.last-protein'), 'clock'],
  ['eve_kcal', 'Day before: energy, kcal', 0],
  ['eve_alcohol_g', 'Day before: alcohol, g', 1],
  ['eve_sleep_min', 'Night before: sleep', 'hm'],
  ['eve_sets_2d', 'Working sets in the 2 days before', 0],
];

dash.calc('draw_diff', {
  inputs: ['windows_labs'],
  fn: (windows) => {
    if (windows.length < 2) return [];
    const [previous, last] = oldestFirst(windows, 'draw_date').slice(-2);
    return BEFORE_DRAWS.map(([field, label, format]) => {
      const [a, b] = [numberOrNull(previous[field]), numberOrNull(last[field])];
      const change = a === null || b === null ? null : Math.round((b - a) * 100) / 100;
      return { factor: field, label, format, prev: a, last: b, change, prev_date: previous.draw_date, last_date: last.draw_date };
    });
  },
});
