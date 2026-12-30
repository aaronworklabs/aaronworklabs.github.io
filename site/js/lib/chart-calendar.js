// Calendar coverage uses the export's entire recorded span. A missing interior
// date belongs in the denominator even if the export omitted its row.
import { DAY, daysBetween, isoDate, parseDate } from './format.js';

export function logCalendar(rows) {
  const dates = new Map(rows.map((r) => [r.date, r]));
  const [first, last] = d3.extent(dates.keys());
  if (!first || !last) return { years: [], weeks: () => [] };
  const years = d3
    .range(+first.slice(0, 4), +last.slice(0, 4) + 1)
    .reverse()
    .map(String);
  function weeks(year) {
    if (!years.includes(String(year))) return [];
    const start = Math.max(+parseDate(first), +parseDate(`${year}-01-01`));
    const end = Math.min(+parseDate(last), +parseDate(`${year}-12-31`));
    const groups = [];
    for (let t = start; t <= end; t += DAY) {
      const date = isoDate(t);
      if (t === start || new Date(t).getUTCDay() === 1) groups.push([]);
      groups.at(-1).push(dates.get(date) || { date, logged: false, exclude_reason: 'missing day' });
    }
    return groups.map((days) => {
      const full = days.filter((r) => r.logged === true);
      return { days, full, percent: Math.round((100 * full.length) / days.length), partial: days.length < 7 };
    });
  }
  return { years, weeks };
}

export function logFreshness(rows, asOf) {
  const end = isoDate(asOf);
  const latest = d3.max(rows, (r) => (r.logged === true && r.date <= end ? r.date : null));
  if (!latest) return { latest: null, current: false };
  return { latest, current: daysBetween(parseDate(latest), asOf) <= 30 };
}
