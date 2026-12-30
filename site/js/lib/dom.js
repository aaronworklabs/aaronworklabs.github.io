// Page elements: numbers that name their source, tiles, chips, table cells and text with live numbers.
import { getRows } from './data.js';
import { blank, clockTime, hoursMinutes, longDate, num, signed } from './format.js';

export function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (!blank(text)) el.textContent = text;
  return el;
}

export function span(...content) {
  const el = make('span');
  el.append(...content);
  return el;
}

export const small = (text) => make('span', 'fat-k', text);
export const emptyNote = (el, text) => el.replaceChildren(make('p', 'hd-empty', text));

// ---------- numbers ----------

// A number that names where it came from: dataset, field and the row's 'field=value' condition.
// The tests look every one up again.
export function mark(dataset, field, where, text, className) {
  const el = make('span', `hd-num${className ? ` ${className}` : ''}`, text);
  el.dataset.source = dataset;
  el.dataset.field = field;
  if (where) el.dataset.where = where;
  return el;
}

// Values inside a 'field=value&field=value' condition
export const encodeValue = (v) => String(v).replace(/%/g, '%25').replace(/&/g, '%26').replace(/=/g, '%3D');
const decodeValue = (v) => v.replace(/%3D/g, '=').replace(/%26/g, '&').replace(/%25/g, '%');

// The row a condition picks: the first one without a condition, the newest that has the field for 'last'
export function findRow(rows, where, field) {
  if (!where) return rows[0];
  if (where === 'last') return rows.findLast((r) => !blank(r[field]));
  const conditions = where.split('&').map((c) => c.split('=').map(decodeValue));
  return rows.find((r) => conditions.every(([k, v]) => String(r[k]) === v));
}

// Text with [[dataset.field|where|format]] in it, each replaced by the live number
export function liveText(text, el) {
  (text || '').split(/(\[\[.+?\]\])/).forEach((part) => {
    const token = /^\[\[(\w+)\.(\w+)\|(.*?)\|(.*?)\]\]$/.exec(part);
    if (!token) return part && el.append(part);
    const [, dataset, field, where, format] = token;
    const row = findRow(getRows(dataset), where, field);
    el.append(mark(dataset, field, where, formatValue(row?.[field], format, field)));
  });
  return el;
}

// format: a count of decimals, date, clock, hm (hours and minutes) or text; '+' in front shows the sign
// and '±' a range. Changes always show their sign.
export function formatValue(value, format, field) {
  if (blank(value)) return '—';
  const [, sign, kind] = /^([+±]?)(.*)$/.exec(format);
  const withSign = sign === '+' || /change|delta/.test(field);
  const duration = (v) => hoursMinutes(v, withSign);
  const show = { date: longDate, clock: clockTime, hm: duration, text: String }[kind];
  return (sign === '±' ? '±' : '') + (show ? show(value) : (withSign ? signed : num)(value, +kind));
}

// ---------- chips and tiles ----------

export const chip = (label, tone = 'neutral') => make('span', `hd-chip hd-${tone}`, label);

const STATES = {
  on_track: ['On track', 'ok'],
  off_track: ['Off track', 'bad'],
  insufficient: ['Insufficient data', 'neutral'],
  current: ['Current', 'ok'],
  aging: ['Aging', 'warn'],
  stale: ['Stale', 'bad'],
};
export function stateChip(state, more = '') {
  const [label, tone] = STATES[state] || [state || '—'];
  return chip(label + more, tone);
}

// A headline number: label, value, unit, a line of detail, and a tone (ok, warn, bad or info)
export function tile(label, value, unit, detail, tone) {
  const el = make('div', `hd-tile${tone ? ` ov-t-${tone}` : ''}`);
  const number = make('div', 'hd-tile-v');
  number.append(value);
  if (unit) number.append(make('span', 'hd-u', unit));
  const line = make('div', 'hd-tile-d');
  line.append(detail || '');
  el.append(make('div', 'hd-tile-l', label), number, line);
  return el;
}

// ---------- table cells ----------

// A cell with text or an element; long text wraps in a bounded box
export function addCell(tr, content, className) {
  const td = make('td', className);
  if (content instanceof Node) td.append(content);
  else if (typeof content === 'string' && content.length > 40) td.append(make('div', 'hd-tw', content));
  else td.textContent = blank(content) ? '—' : content;
  tr.append(td);
  return td;
}

export function addCellOf(tr, className, ...content) {
  const td = make('td', className);
  td.append(...content);
  tr.append(td);
  return td;
}

export const addNumber = (tr, dataset, field, where, text, className) =>
  addCellOf(tr, `hd-r${className ? ` ${className}` : ''}`, mark(dataset, field, where, text));

// A heading row across the table
export function groupRow(columns, ...content) {
  const tr = make('tr', 'hd-grp');
  addCellOf(tr, '', ...content).colSpan = columns;
  return tr;
}
