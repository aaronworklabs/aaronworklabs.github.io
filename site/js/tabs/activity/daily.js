// Activity: steps, energy, exercise minutes, VO2max and daylight.
import { dailyChart } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing, targetLine } from '../../lib/data.js';
import { hourTicks, hoursMinutes, num } from '../../lib/format.js';

dash.draw('ac_exwk', (el) => {
  if (missing(el, ['evidence'])) return;
  const row = getRows('evidence').find((r) => r.id === 'exercise_min');
  el.textContent = Number.isFinite(row?.mean) ? hoursMinutes(row.mean * 7) : '—';
});

dash.draw('ch_steps', (el) =>
  dailyChart(el, 'activity_daily', 'steps', {
    range: 'activity',
    d: 0,
    refs: targetLine('steps', (steps) => `${num(steps, 0)} steps`),
    yFmt: (v) => d3.format('~s')(v),
    aria: 'Apple Watch steps per day with 7-day mean and target line',
  }),
);

dash.draw('ch_kcal', (el) =>
  dailyChart(el, 'activity_daily', 'active_kcal', {
    range: 'activity',
    d: 0,
    yFmt: (v) => d3.format('~d')(v),
    aria: 'Active energy per day with 7-day mean',
  }),
);

dash.draw('ch_ex', (el) =>
  dailyChart(el, 'activity_daily', 'exercise_min', {
    range: 'activity',
    yFmt: (v) => hoursMinutes(v),
    yTicks: hourTicks,
    tipFmt: (v) => hoursMinutes(v),
    aria: 'Apple exercise time per day in hours and minutes, with its mean line',
  }),
);

dash.draw('ch_vo2', (el) =>
  dailyChart(el, 'activity_daily', 'vo2max', {
    range: 'activity',
    roll: 60,
    minN: 2,
    d: 1,
    dotR: 2.5,
    dotName: 'Estimate',
    snap: 10,
    yFmt: (v) => d3.format('.1f')(v),
    aria: 'Apple VO2max estimates with 60-day mean',
  }),
);

dash.draw('ch_walk', (el) =>
  dailyChart(el, 'activity_daily', 'walk_hr', {
    range: 'activity',
    d: 0,
    yFmt: (v) => d3.format('~d')(v),
    aria: 'Walking heart rate with 7-day mean',
  }),
);

dash.draw('ch_day', (el) =>
  dailyChart(el, 'activity_daily', 'daylight_min', {
    range: 'activity',
    yFmt: (v) => hoursMinutes(v),
    yTicks: hourTicks,
    tipFmt: (v) => hoursMinutes(v),
    aria: 'Time in daylight per day in hours and minutes, with its mean line',
  }),
);
