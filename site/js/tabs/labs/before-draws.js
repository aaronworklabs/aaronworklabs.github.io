// Labs: diet and lifestyle in the 90 days before each draw.
import { dash } from '../../lib/dash.js';
import { getRows, missing, newestFirst, resultNear } from '../../lib/data.js';
import { addCell, chip, encodeValue, make, mark } from '../../lib/dom.js';
import { clockTime, daysBetween, hoursMinutes, longDate, num, parseDate, shortDateYear, signed } from '../../lib/format.js';

const LAB_COLUMNS = [
  'Apolipoprotein B (ApoB)',
  'LDL-Cholesterol',
  'Triglycerides',
  'High-Sensitivity C-Reactive Protein (hs-CRP)',
  'Hemoglobin A1c (HbA1c)',
  'Insulin',
  'Alanine Aminotransferase (ALT)',
  'Gamma-glutamyl Transferase (GGT)',
];
const LIFESTYLE_COLUMNS = [
  ['satfat_g', 1],
  ['fiber_g', 1],
  ['carbs_g', 0],
  ['sugars_g', 0],
  ['alcohol_g', 1],
  ['kcal', 0],
  ['protein_g', 0],
  ['last_food_h', 'clock'],
  ['steps', 0],
  ['sets_wk', 1],
  ['weight_trend', 1],
  ['sleep_min', 'hm'],
  ['sauna_wk', 1],
];

// format: how many decimals, 'clock' or 'hm' (hours and minutes)
const show = (v, format) => (format === 'clock' ? clockTime(v) : format === 'hm' ? hoursMinutes(v) : num(v, format));
const showChange = (v, format) => {
  if (v === null) return '—';
  return format === 'clock' ? `${signed(v, 1)} h` : format === 'hm' ? hoursMinutes(v, true) : signed(v, format);
};

dash.draw('t_windows_labs', (el) => {
  if (missing(el, ['windows_labs', 'labs'], true)) return;
  el.replaceChildren(
    ...newestFirst(getRows('windows_labs'), 'draw_date').map((r) => {
      const tr = make('tr');
      addCell(tr, longDate(r.draw_date));
      LAB_COLUMNS.forEach((biomarker) => addCell(tr, resultNear(biomarker, r.draw_date), 'hd-r'));
      LIFESTYLE_COLUMNS.forEach(([field, format]) => addCell(tr, show(r[field], format), 'hd-r'));
      return tr;
    }),
  );
});

dash.draw('t_draw_diff', (el) => {
  if (missing(el, ['draw_diff'], true)) return;
  el.replaceChildren(
    ...getRows('draw_diff').map((r) => {
      const tr = make('tr');
      addCell(tr, r.label);
      addCell(tr, show(r.prev, r.format), 'hd-r');
      addCell(tr, show(r.last, r.format), 'hd-r');
      addCell(tr, showChange(r.change, r.format), 'hd-r');
      return tr;
    }),
  );
});

const LOWER_IS_WORSE = ['HDL-Cholesterol', 'Vitamin D', 'Omega-3 Total / OmegaCheck'];

// Which priority markers moved past their normal swing at the latest draw
dash.draw('dd_labs', (el) => {
  if (missing(el, ['lab_priority', 'draw_diff'], true)) return;
  const last = getRows('draw_diff')[0]?.last_date;
  const sameDraw = (date) => date && last && Math.abs(daysBetween(parseDate(date), parseDate(last))) <= 2;
  const moved = getRows('lab_priority').filter((r) => r.beats && sameDraw(r.latest_date));
  if (!moved.length) {
    el.replaceChildren(make('li', '', 'None: every priority marker at the latest draw stayed inside its RCV.'));
    return;
  }
  el.replaceChildren(
    ...moved.map((r) => {
      const worse = LOWER_IS_WORSE.includes(r.biomarker) ? r.change_pct <= 0 : r.change_pct > 0;
      const show = (field, text) => mark('lab_priority', field, `biomarker=${encodeValue(r.biomarker)}`, text);
      const li = make('li');
      li.append(
        chip(worse ? 'Adverse' : 'Favorable', worse ? 'bad' : 'ok'),
        ` ${r.label}: `,
        show('previous', String(+r.previous)),
        ` (${shortDateYear(r.previous_date)}) to `,
        show('latest', String(+r.latest)),
        ` ${r.units} (${shortDateYear(r.latest_date)}), `,
        show('change_pct', signed(r.change_pct, 1)),
        '% vs RCV ',
        show('rcv_pct', num(r.rcv_pct, 1)),
        '%',
      );
      return li;
    }),
  );
});
