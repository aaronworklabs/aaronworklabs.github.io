// Model estimates in words: what one more drink, coffee or workout does to the next night.
import { isNumber, num, signed } from './format.js';
import { words } from './text.js';

export const VERDICT = { clear: 'clear', suggestive: 'suggestive only', 'no clear effect': 'no clear effect' };
export const VERDICT_LONG = {
  clear: 'clear: survives the multiple-test correction',
  suggestive: 'suggestive: p < 0.05 but not after the correction',
  'no clear effect': 'no clear effect',
};
export const verdictClass = (r) => ({ clear: 'hd-strong', 'no clear effect': 'lv-nc' })[r.verdict] || '';

// measures where less is better, and how the chart says so
const TURNED = {
  lowest_hr: 'a lower heart rate plots right',
  latency_min: 'falling asleep faster plots right',
  wchg: 'less weight gain plots right',
  temp_f: 'a cooler night plots right',
  resp_rate: 'slower breathing plots right',
  rhr_next: 'a lower resting heart rate plots right',
};
export const unitNote = (unit, outcome) =>
  [unit === 'SD' ? 'SD of a night’s swing' : unit === '%' ? '' : unit, TURNED[outcome]].filter(Boolean).join('; ');

const DECIMALS = { '%': 1, bpm: 2, min: 1, pts: 1, SD: 2, '/min': 2, '°F': 2, lb: 2, g: 1 };
export const nightDecimals = (unit) => DECIMALS[unit] ?? 1;
export const nightEffect = (v, unit) =>
  isNumber(v) ? signed(v, nightDecimals(unit)) + (unit === '%' ? '%' : unit ? ` ${unit}` : '') : '—';
export const tickFor = (unit) => (v) => (v > 0 ? '+' : '') + d3.format('.2~f')(v) + (unit === '%' ? '%' : '');

// What a factor means. Display names come from the sample.
export const factorText = (r) =>
  words.has(`food.factor.${r.exposure}`) ? words(`food.factor.${r.exposure}`) : `${r.exposure_label}, ${r.unit_label}`;

// A model row as the forest chart wants it
export function effectRow(r, label) {
  const unit = r.outcome_unit === '%' ? '%' : ` ${r.outcome_unit}`;
  const show = (v) => signed(v, r.outcome_unit === '°F' ? 2 : 1);
  return {
    label: label(r),
    effect: r.effect,
    ci_lo: r.ci_lo,
    ci_hi: r.ci_hi,
    verdict: r.verdict,
    tip: [
      `${r.outcome_label}: ${show(r.effect)}${unit} (95% ${show(r.ci_lo)} to ${show(r.ci_hi)})`,
      `${num(r.n, 0)} nights · ${VERDICT_LONG[r.verdict] || r.verdict}`,
    ],
  };
}
