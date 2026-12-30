// Food: daily nutrition and which days are logged in full.
import { logCalendar, logFreshness } from '../../lib/chart-calendar.js';
import { barChart, dailyChart } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { make } from '../../lib/dom.js';
import { clockTime, longDate, num, shortDate, today } from '../../lib/format.js';
import { nutritionStatus } from './coverage.js';

dash.draw('nu_status', (el) => {
  el.textContent = nutritionStatus(el.dataset.k);
});

dash.draw('nu_banner', (el) => {
  if (missing(el, ['nutrition_daily'])) return;
  const { latest, current } = logFreshness(getRows('nutrition_daily'), today());
  el.replaceChildren(
    make('b', '', !latest ? 'No complete food logs. ' : current ? 'Recent food logs. ' : 'Food logs are over 30 days old. '),
    latest ? `Last complete day was ${longDate(latest)}. Only fully logged days count toward nutrient averages.` : '',
  );
  el.style.borderLeftColor = current ? 'var(--ok)' : '';
});

// ---------- one chart per nutrient ----------

const MEASURES = {
  kcal: { unit: 'kcal', decimals: 0 },
  protein_g_kg: { unit: 'g/kg', decimals: 2 },
  satfat_g: { unit: 'g', decimals: 1 },
  fiber_g: { unit: 'g', decimals: 1 },
  alcohol_g: { unit: 'g', decimals: 1 },
  sodium_mg: { unit: 'mg', decimals: 0 },
};

dash.draw('ch_nu', (el) => {
  if (missing(el, ['nutrition_daily'], true)) return;
  const field = el.dataset.f;
  const common = { range: 'nutrition', filter: (r) => r.logged === true };
  if (field === 'last_food_h') {
    const aria = 'Time of the last food entry on logged days, with its mean line';
    dailyChart(el, 'nutrition_daily', field, { ...common, aria, yFmt: clockTime, tipFmt: clockTime });
    return;
  }
  const { unit, decimals } = MEASURES[field];
  const metric = getRows('evidence').find((r) => r.source === 'nutrition_daily' && r.field === field);
  const refs =
    metric?.threshold == null
      ? []
      : [
          {
            y: metric.threshold,
            label: `Target ${metric.op === '<' ? '<' : '≥'} ${metric.threshold} ${unit}`,
          },
        ];
  dailyChart(el, 'nutrition_daily', field, {
    ...common,
    aria: `${field} on logged days with its mean line`,
    refs,
    yFmt: d3.format('~f'),
    tipFmt: (v) => `${num(v, decimals)} ${unit}`,
  });
});

// ---------- how complete the log is ----------

dash.draw('nu_years', (el) => {
  const { years } = logCalendar(getRows('nutrition_daily'));
  const keep = el.value;
  el.replaceChildren(...years.map((year) => new Option(year)));
  if (years.includes(keep)) el.value = keep;
});

const APP = { MFP: 'MyFitnessPal' };

// 'MyFitnessPal 5, Cronometer 2'
const counted = (rows, nameOf) =>
  d3
    .rollups(rows, (group) => group.length, nameOf)
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => `${name} ${n}`)
    .join(', ');

dash.draw('ch_nu_log', (el) => {
  if (missing(el, ['nutrition_daily'])) return;
  const year = dash.picked('nu-year');
  const weeks = logCalendar(getRows('nutrition_daily')).weeks(year);
  const days = d3.sum(weeks, (w) => w.days.length);
  const full = d3.sum(weeks, (w) => w.full.length);
  const caption = days
    ? `${longDate(weeks[0].days[0].date)} to ${longDate(weeks.at(-1).days.at(-1).date)} · ${num(full, 0)} of ${num(days, 0)} days logged (${num((100 * full) / days, 0)}%).`
    : `No logged days in ${year}.`;

  const box = make('div');
  el.replaceChildren(make('p', 'hd-sub nu-cap', caption), box);
  barChart(box, {
    height: 170,
    name: 'Logged',
    aria: `Share of days logged per week in ${year}`,
    empty: `No logged days in ${year}.`,
    yFmt: (v) => `${v}%`,
    refs: [{ y: 70, label: '70%' }],
    data: weeks.map((w) => {
      const skipped = w.days.filter((r) => r.logged !== true);
      return {
        y: w.percent,
        xl: shortDate(w.days[0].date),
        muted: w.percent < 70 || w.partial,
        tip: `${longDate(w.days[0].date)} to ${longDate(w.days.at(-1).date)}`,
        lines: [
          `Logged: ${w.full.length} of ${w.days.length} days (${w.percent}%)`,
          w.full.length && `App: ${counted(w.full, (r) => APP[r.source] || r.source || 'other')}`,
          skipped.length && `Not counted: ${counted(skipped, (r) => r.exclude_reason || 'no log')}`,
        ].filter(Boolean),
      };
    }),
  });
});
