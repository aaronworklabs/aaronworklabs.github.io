// Helpers used by more than one food section.
import { VERDICT } from '../../lib/effects.js';
import { isNumber, lowerFirst, num, pText, signed } from '../../lib/format.js';

const DECIMALS = { SD: 2, '/min': 2, '°F': 2, lb: 2 };

export const effectText = (v, unit) =>
  isNumber(v) ? signed(v, DECIMALS[unit] ?? 1) + (unit === '%' ? '%' : unit ? ` ${unit}` : '') : '—';

export const effectTip = (r) => [
  `${effectText(r.effect, r.unit)} (95% ${effectText(r.ci_lo, r.unit)} to ${effectText(r.ci_hi, r.unit)})`,
  `p ${pText(r.p)}, q ${pText(r.q)}: ${VERDICT[r.verdict] || r.verdict}`,
];

// The nights behind an estimate: those with the food, of all; or all of them for an amount
const isPart = (nights, all) => isNumber(nights) && isNumber(all) && +nights < +all;

export const nightsText = (nights, all) => (isPart(nights, all) ? `${num(nights, 0)} of ${num(all, 0)}` : num(all, 0));

export const nightsTip = (nights, all) =>
  isPart(nights, all)
    ? `n = ${num(nights, 0)} nights with it, of ${num(all, 0)}`
    : `n = ${num(all, 0)} nights (an amount, so every night counts)`;

// A model row for the factor charts, turned so that right is better. `dose` says what one step is.
export function factorRow(r, label, { nights = r.n_on, dose, notes = [] } = {}) {
  const show = (v) => effectText(v, r.unit);
  return {
    label,
    g: r.gain,
    lo: r.gain_lo,
    hi: r.gain_hi,
    verdict: r.verdict,
    n: nightsText(nights, r.n),
    tip: [
      `${r.outcome_label}: ${show(r.effect)} (95% ${show(r.ci_lo)} to ${show(r.ci_hi)})${dose ? `, ${dose}` : ''}`,
      `p ${pText(r.p)}, q ${pText(r.q)}: ${VERDICT[r.verdict] || r.verdict}`,
      ...notes,
    ],
  };
}

export const leverNotes = (r) => [nightsTip(r.n_on, r.n), `From the levers model, ${lowerFirst(r.era)}`];
