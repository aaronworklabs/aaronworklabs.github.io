// Sleep: nightly recovery, sleep time and stages.
import { GRAY, REFERENCE, barChart, dailyChart, lineChart, pointsOf, rollingMean, weeklyMeans } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { gateRow, getRows, missing, oldestFirst } from '../../lib/data.js';
import { DAY, hourTicks, hoursMinutes, longDate, num, shortDate } from '../../lib/format.js';

// ---------- Recovery and sleep ----------

dash.draw('sleep_goal', (el) => {
  const evidence = getRows('evidence').find((r) => r.id === 'sleep_total');
  if (!evidence) return el.replaceChildren();
  const { threshold, status, days, included } = evidence;
  const rule = threshold == null || status === 'insufficient' ? '' : ` · Target ${status} (≥ ${hoursMinutes(threshold)})`;
  el.textContent = `${included}/${days} nights${rule}`;
});

dash.draw('illness', (el) => {
  const r = gateRow('illness_flag');
  const on = !!r && r.status === 'flagged';
  el.style.display = on ? '' : 'none';
  if (missing(el, ['gates'])) return;
  el.textContent = on
    ? `Illness or overreach pattern in the last 28 days: ${r.detail} (3 or more nights in a row with HRV below its usual range and lowest heart rate above baseline).`
    : '';
});

dash.draw('ch_hrv', (el) =>
  dailyChart(el, 'sleep_daily', 'hrv_oura_ms', {
    range: 'recovery',
    bandFrom: 'hrv',
    d: 0,
    yFmt: (v) => d3.format('~d')(v),
    tipFmt: (v) => `${num(v, 0)} ms`,
    aria: 'Nightly HRV in milliseconds, with a baseline band when available',
  }),
);

dash.draw('ch_lhr', (el) =>
  dailyChart(el, 'sleep_daily', 'lowest_hr', {
    range: 'recovery',
    bandFrom: 'lowest_hr',
    d: 1,
    yFmt: (v) => d3.format('~d')(v),
    aria: 'Lowest night heart rate with 7-day mean and optional baseline band',
  }),
);

dash.draw('ch_sleep', (el) =>
  dailyChart(el, 'sleep_daily', 'total_min', {
    range: 'recovery',
    yFmt: (v) => hoursMinutes(v),
    yTicks: hourTicks,
    tipFmt: (v) => hoursMinutes(v),
    aria: 'Nightly sleep in hours and minutes, with its mean line',
  }),
);

dash.draw('ch_eff', (el) =>
  dailyChart(el, 'sleep_daily', 'efficiency_pct', {
    range: 'recovery',
    d: 1,
    yFmt: (v) => d3.format('~d')(v),
    aria: 'Sleep efficiency percent with 7-day mean',
  }),
);

const ok = (r) => r.stage_ok;

dash.draw('ch_stages', (el) => {
  if (missing(el, ['sleep_daily'], true)) return;
  const rows = oldestFirst(getRows('sleep_daily').filter(ok), 'date');
  const deep = pointsOf(rows, 'deep_min');
  const rem = pointsOf(rows, 'rem_min');
  if (!deep.length) {
    el.replaceChildren();
    return;
  }
  const end = deep.at(-1).x;
  const days = +dash.picked('rng-recovery');
  const since = days ? new Date(+end - (days - 1) * DAY) : null;
  const long = end - (since || deep[0].x) > 400 * DAY;
  const f = (s) => {
    const p = s.filter((q) => (!since || q.x >= since) && q.y !== null);
    return long ? rollingMean(weeklyMeans(p), 56, 4) : rollingMean(p, 7);
  };
  lineChart(el, {
    height: 190,
    snap: long ? 4 : 3,
    aria: `Deep and REM sleep in hours and minutes, ${long ? '8-week' : '7-day'} means, current algorithm era only`,
    xDomain: since ? [since, end] : null,
    series: [
      { name: 'Deep', color: REFERENCE, pts: f(deep) },
      { name: 'REM', color: GRAY, pts: f(rem) },
    ],
    tipFmt: (v) => hoursMinutes(v),
    yFmt: (v) => hoursMinutes(v),
    yTicks: hourTicks,
  });
});

dash.draw('ch_ready', (el) =>
  dailyChart(el, 'sleep_daily', 'readiness', {
    range: 'recovery',
    d: 0,
    yFmt: (v) => d3.format('~d')(v),
    aria: 'Oura readiness score with 7-day mean',
  }),
);

function tagBars(el, field, name, ref) {
  if (missing(el, ['tags_weekly'], true)) return;
  const rows = oldestFirst(getRows('tags_weekly'), 'week').slice(-16);
  barChart(el, {
    height: 170,
    name,
    yFmt: (v) => d3.format('~d')(v),
    refs: ref ? [{ y: ref, label: `${ref} / week` }] : null,
    aria: `${name} per week, last 16 weeks`,
    data: rows.map((r) => ({
      y: +r[field],
      xl: shortDate(r.week),
      tip: `Week of ${longDate(r.week)}`,
      lines: [`${name}: ${r[field]}`],
    })),
  });
}

dash.draw('ch_alcohol', (el) => tagBars(el, 'alcohol_days', 'Alcohol-tagged days', null));

// ---------- Notes on these numbers ----------
