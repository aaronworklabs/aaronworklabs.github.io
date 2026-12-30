// Looking up rows, and the few datasets that several tabs read.
import { dash } from './dash.js';
import { daysBetween, isNumber, parseDate } from './format.js';

export const getRows = (id) => dash.data(id).data || [];

// True while a dataset the drawing needs isn't there; it shows a dash (or nothing, for a list or table) instead.
export function missing(el, ids, empty) {
  if (ids.every((id) => dash.data(id).status === 'ok')) return false;
  el.replaceChildren(empty ? '' : '—');
  return true;
}

export function byId(rows) {
  const map = new Map(rows.map((r) => [r.id, r]));
  return (id) => map.get(id) || {};
}

// Rows sorted by a text field, such as a date or a period
export const oldestFirst = (rows, field) => d3.sort(rows, (r) => String(r[field]));
export const newestFirst = (rows, field) => d3.sort(rows, (a, b) => d3.descending(String(a[field]), String(b[field])));

// What a protocol aims for: the pass line saved for it
export const targetOf = (id) => getRows('protocols').find((r) => r.id === id)?.threshold;

// The target as a chart's reference lines: one, or none when the protocol has no number
export function targetLine(id, label) {
  const target = targetOf(id);
  return isNumber(target) ? [{ y: +target, label: label(+target) }] : [];
}

export const REGION = { arms: 'Arms', legs: 'Legs', trunk: 'Trunk', gynoid: 'Glutes and hips' };

// ---------- labs ----------

// A marker's result within 2 days of a draw
export function resultNear(biomarker, drawDate) {
  const draw = parseDate(drawDate);
  if (!draw) return '—';
  let best = 3;
  let result = '—';
  for (const row of getRows('labs')) {
    if (row.biomarker !== biomarker || !isNumber(row.value) || !Number.isFinite(+row.value)) continue;
    const day = parseDate(row.date);
    if (!day) continue;
    const distance = Math.abs(daysBetween(day, draw));
    if (distance > 2) continue;
    // Two equally close but different results cannot be resolved from date alone.
    if (distance === best && result !== String(+row.value)) result = '—';
    if (distance < best) {
      best = distance;
      result = String(+row.value);
    }
  }
  return result;
}

// ---------- assessments: one row per question the overview answers ----------

export const assessRows = () => getRows('assessments');
export const assess = (id) => assessRows().find((r) => r.id === id) || {};

// ---------- gates: the last 28 days against the 90 before, and how much is just noise ----------

export const DURATION_GATES = ['sleep_total', 'sleep_deep', 'sleep_rem', 'exercise_min', 'daylight'];
export const gateRow = (id) => getRows('gates').find((r) => r.id === id);

// ---------- travel ----------

// Days away in each year, month or week, as { days, frac: share of the period, text: the places }
export function awayFor(kind) {
  const rows = getRows('travel');
  if (kind !== 'year') return Object.fromEntries(rows.filter((r) => r.kind === kind).map((r) => [r.period, awayIn(r, kind)]));

  const years = d3.group(
    rows.filter((r) => r.kind === 'day'),
    (r) => String(r.date).slice(0, 4),
  );
  return Object.fromEntries(
    [...years].map(([year, days]) => {
      const places = [...new Set(days.map((r) => r.place).filter(Boolean))];
      const more = places.length > 4 ? ` and ${places.length - 4} more` : '';
      const length = daysBetween(new Date(Date.UTC(+year, 0, 1)), new Date(Date.UTC(+year + 1, 0, 1)));
      const count = new Set(days.map((r) => String(r.date).slice(0, 10))).size;
      return [year, { days: count, frac: count / length, text: places.slice(0, 4).join(', ') + more }];
    }),
  );
}

function awayIn(row, kind) {
  const [year, month] = String(row.period).split('-');
  const length = kind === 'week' ? 7 : new Date(Date.UTC(+year, +month, 0)).getUTCDate();
  const days = +row.days_away || 0;
  return { days, frac: Math.min(1, days / length), text: row.places || '' };
}
