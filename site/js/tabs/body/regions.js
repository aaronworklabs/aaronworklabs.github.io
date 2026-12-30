// Body: sets for a muscle group against lean mass in that region.
import { COLORS, GRAY, REFERENCE, lineChart, pointsOf } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { REGION, getRows, missing } from '../../lib/data.js';
import { addCell, encodeValue, make, mark } from '../../lib/dom.js';
import { DAY, isNumber, longDate, num, parseDate, shortDate, signed } from '../../lib/format.js';
import { scatterPlot } from '../../lib/scatter.js';
import { words } from '../../lib/text.js';
import { showCase } from './common.js';

const MONTH = d3.utcFormat('%b %Y');

const pickedRegion = () => dash.picked('ra-region');
const linkFor = (region) => getRows('region_attribution').find((r) => r.region === region && r.primary);
const summaryFor = (region) => getRows('region_summary').find((r) => r.region === region);

// ---------- the sentence for the picked region ----------

dash.draw('ra_case', (el) => {
  if (missing(el, ['region_attribution'])) return;
  showCase(el, linkFor(pickedRegion())?.verdict === 'clear');
});

// One figure in it: data-f is the field, data-src="a" reads the link instead of the summary, and
// data-fmt="plain" leaves out the sign
dash.draw('ra_num', (el) => {
  const { f: field, src, fmt, d: decimals = 2 } = el.dataset;
  const dataset = src === 'a' ? 'region_attribution' : 'region_summary';
  if (missing(el, [dataset])) return;
  const region = pickedRegion();
  if (field === 'region') {
    el.textContent = REGION[region];
    return;
  }
  const row = src === 'a' ? linkFor(region) : summaryFor(region);
  if (!row) {
    el.textContent = '—';
    return;
  }
  const value = row[field];
  const text = field === 'peak_date' ? MONTH(parseDate(value)) : (fmt === 'plain' ? num : signed)(value, +decimals);
  el.replaceChildren(mark(dataset, field, src === 'a' ? `id=${encodeValue(row.id)}` : `region=${region}`, text));
});

// ---------- over time: lean at each scan, and sets each week ----------

dash.draw('ra_chart', (el) => {
  if (missing(el, ['region_series'], true)) return;
  const region = pickedRegion();
  const rows = getRows('region_series').filter((r) => r.region === region);
  const from = parseDate(words('training.log-from'));
  const xDomain = [from, d3.max(rows, (r) => parseDate(r.date))];
  if (el.dataset.part === 'lean') drawLean(el, region, rows, xDomain);
  else drawSets(el, region, rows, xDomain);
});

function drawLean(el, region, rows, xDomain) {
  const scans = rows.filter((r) => r.kind === 'scan' && parseDate(r.date) >= xDomain[0] - 30 * DAY);
  lineChart(el, {
    height: 170,
    xDomain,
    aria: `${REGION[region]} lean mass at each scan with its smoothed trend`,
    series: [{ name: 'Trend', color: REFERENCE, pts: pointsOf(scans, 'trend') }],
    points: [
      {
        name: 'Scan (as reported)',
        color: GRAY,
        hollow: true,
        r: 3,
        pts: pointsOf(
          scans.filter(
            (s) =>
              !getRows('dexa_lsc').some((a) => a.disputed && a.date === s.date && a.metric === region + '_lean_lbs'),
          ),
          'lean',
        ),
      },
    ],
    tipFmt: (v) => `${num(v, 2)} lb`,
    snap: 40,
    yFmt: d3.format('.1f'),
  });
}

function drawSets(el, region, rows, xDomain) {
  const weeks = rows.filter((r) => r.kind === 'week');
  lineChart(el, {
    height: 140,
    xDomain,
    y0: true,
    aria: `${REGION[region]} working sets per week with an 8-week mean`,
    series: [{ name: '8-week mean', color: COLORS[0], pts: pointsOf(weeks, 'sets_8wk') }],
    points: [{ name: 'Week', color: GRAY, r: 2, pts: pointsOf(weeks, 'sets') }],
    tipFmt: (v) => `${num(v, 1)} sets`,
    snap: 4,
    yFmt: d3.format('~d'),
  });
}

// ---------- each scan interval ----------

dash.draw('ra_scatter', (el) => {
  if (missing(el, ['region_attribution', 'region_intervals'], true)) return;
  const region = pickedRegion();
  const fit = linkFor(region);
  const intervals = getRows('region_intervals').filter((r) => r.region === region && r.driver === fit?.driver);
  if (intervals.length < 3) {
    el.replaceChildren();
    return;
  }
  scatterPlot(el, {
    height: 240,
    aria: `${REGION[region]} lean change per month in each scan interval, net of the week-before-scan and machine terms, against ${fit.driver_label.toLowerCase()} per week`,
    points: intervals.map((row) => ({ x: +row.x, y: +row.rate_adj, color: COLORS[0], row })),
    fits: [{ fit, color: COLORS[0] }],
    xMin: 0,
    xFmt: d3.format('~f'),
    describe: (row) => [
      `${shortDate(row.interval_start)} to ${longDate(row.scan_date)} (${row.days} days)`,
      `${fit.driver_label}: ${num(row.x, 1)} a week`,
      getRows('dexa_lsc').some((a) => a.disputed && a.date === row.scan_date && a.metric === region + '_lean_lbs')
        ? 'Reported change withheld'
        : `Change as reported: ${signed(row.change, 2)} lb`,
      `Net of the week before the scan: ${signed(row.rate_adj, 2)} lb a month`,
    ],
  });
});

// ---------- every region ----------

dash.draw('ra_table', (el) => {
  if (missing(el, ['region_summary', 'region_attribution'], true)) return;
  el.replaceChildren(
    ...getRows('region_summary').map((r) => {
      const link = getRows('region_attribution').find((a) => a.region === r.region && a.primary) || {};
      const peak = `${signed(r.from_peak, 2)} (${MONTH(parseDate(r.peak_date))})`;
      const slope = isNumber(link.slope) && `${signed(link.slope, 2)} (${signed(link.lo, 2)} to ${signed(link.hi, 2)})`;
      const sameSide = isNumber(r.asym_same_side) ? ` (same side ${num(r.asym_same_side, 0)} of 8 scans)` : '';
      const tr = make('tr');
      addCell(tr, REGION[r.region]);
      addCell(tr, num(r.trend_now, 1), 'hd-r');
      addCell(tr, signed(r.d_1y, 2), 'hd-r');
      addCell(tr, peak, 'hd-r');
      addCell(tr, num(r.sets_12wk, 1), 'hd-r');
      addCell(tr, num(r.sets_peak_era, 1), 'hd-r');
      addCell(tr, slope || '—', 'hd-r');
      addCell(tr, signed(link.acute, 2), 'hd-r');
      addCell(tr, link.verdict);
      addCell(tr, isNumber(r.asym_now) ? `${signed(r.asym_now, 1)}%${sameSide}` : '—', 'hd-r');
      return tr;
    }),
  );
});
