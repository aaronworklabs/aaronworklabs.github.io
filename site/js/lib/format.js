// Numbers, dates and durations as text. A blank value shows as a dash.
import { words } from './text.js';

export const DAY = 864e5; // in milliseconds

export const blank = (v) => v === null || v === undefined || v === '';
export const isNumber = (v) => !blank(v) && !Number.isNaN(+v);
export const numberOrNull = (v) => (isNumber(v) ? +v : null);

// ---------- numbers ----------

export const num = (v, decimals = 1) =>
  isNumber(v)
    ? (+v).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : '—';

export function signed(v, decimals = 1) {
  if (!isNumber(v)) return '—';
  const rounded = Number((+v).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: decimals })) || 0; // never '-0.0'
  return (rounded > 0 ? '+' : '') + num(rounded, decimals);
}

// '1 night', '2 nights'
const COUNTED = /^(meals|dinners|days|nights|sessions|lifts|sets|retests|drinks)$/;
export const countUnit = (unit, value) => (COUNTED.test(unit) && Math.abs(+value) === 1 ? unit.slice(0, -1) : unit);

export const pText = (p) => (isNumber(p) && +p < 0.001 ? 'under 0.001' : num(p, 3));

// ---------- durations and clock times ----------

// minutes as '7h 5m'
export function hoursMinutes(minutes, withSign) {
  if (!isNumber(minutes)) return '—';
  const n = Math.round(Math.abs(+minutes));
  const [h, m] = [Math.floor(n / 60), n % 60];
  const sign = n === 0 ? '' : +minutes < 0 ? '-' : withSign ? '+' : '';
  return sign + [h && `${h}h`, (m || !h) && `${m}m`].filter(Boolean).join(' ');
}

// axis ticks for minutes: whole, half or quarter hours
export function hourTicks([lo, hi]) {
  const step = [15, 30, 60, 120, 180].find((s) => (hi - lo) / s <= 4) || 240;
  return d3.range(Math.ceil(lo / step) * step, hi + 0.001, step);
}

// hours since midnight as '8:30 PM'
export function clockTime(hours) {
  if (!isNumber(hours)) return '—';
  const minutes = ((Math.round(+hours * 60) % 1440) + 1440) % 1440;
  const h = Math.floor(minutes / 60);
  return `${((h + 11) % 12) + 1}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// ---------- dates, all in UTC so a day never shifts ----------

const parseDay = d3.utcParse('%Y-%m-%d');
const asDate = (v) => (v instanceof Date ? v : parseDate(v));
const dateText = (format) => (v) => (blank(v) ? '—' : d3.utcFormat(format)(asDate(v)));

export const parseDate = (text) => {
  const day = String(text || '').slice(0, 10);
  const parsed = parseDay(day);
  return parsed && parsed.toISOString().slice(0, 10) === day ? parsed : null;
};
export const isoDate = (time) => new Date(time).toISOString().slice(0, 10);
export const longDate = dateText('%b %-d, %Y');
export const shortDate = dateText('%b %-d');
export const shortDateYear = dateText("%b %-d '%y");
export const daysBetween = (a, b) => Math.round((b - a) / DAY);

// The sample data stands still in time, so its text says which day it is.
export function today() {
  if (words.has('page.today')) return parseDate(words('page.today'));
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

// a year, month ('2019-04') or week as a chart label
export function periodLabel(kind, row) {
  if (kind === 'year') return String(row.period);
  return kind === 'month' ? d3.utcFormat('%b ’%y')(parseDate(`${row.period}-01`)) : shortDate(row.period);
}

// For the middle of a sentence; an abbreviation such as HRV stays as it is
export const lowerFirst = (text = '') => (/^.[A-Z]/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1));
