// Body: weight and blood pressure.
import { GRAY, REFERENCE, lineChart, pointsOf } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { DAY, num, parseDate } from '../../lib/format.js';

dash.draw('ch_weight', (el) => {
  if (missing(el, ['weight_daily'], true)) return;
  const rows = getRows('weight_daily');
  const all = pointsOf(rows, 'weight_lb').filter((p) => p.y !== null);
  const end = parseDate(rows.at(-1).date);
  const days = +dash.picked('rng-weight');
  const since = days ? new Date(end - days * DAY) : null;
  const inR = (p) => !since || p.x >= since;
  lineChart(el, {
    height: 230,
    snap: 4,
    aria: 'Morning weight with 7-day mean and 29-day trend',
    xDomain: since ? [since, end] : null,
    points: [{ name: 'Morning weight', color: GRAY, r: 1.8, pts: all.filter(inR) }],
    series: [
      { name: '7-day mean', color: GRAY, width: 1.5, pts: pointsOf(rows, 'weight_7d').filter(inR) },
      { name: '29-day trend', color: REFERENCE, pts: pointsOf(rows, 'trend_29d').filter(inR) },
    ],
    tipFmt: (v) => `${num(v, 1)} lb`,
    yFmt: (v) => d3.format('~f')(v),
  });
});
