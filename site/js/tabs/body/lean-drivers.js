// Body: training, food and energy next to lean mass over time.
import { GRAY, REFERENCE, chartFrame, hide, horizontalGrid, pointsOf, referenceLines, showTip } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing, newestFirst, targetLine, targetOf } from '../../lib/data.js';
import { addCell, emptyNote, make } from '../../lib/dom.js';
import { DAY, hoursMinutes, isNumber, longDate, num, numberOrNull, parseDate, shortDate, signed } from '../../lib/format.js';

// ---------- four panels on one time axis; a crosshair moves across all of them ----------

const [LEFT, RIGHT] = [50, 12]; // room beside each panel, the same for all so that their dates line up
const open = new Map(); // the panels on show, by name: { x, cross, tip }

const PANELS = {
  lean: {
    height: 150,
    aria: 'DEXA lean mass, normalized, with its trend and 95% band, on the shared time axis',
    yFmt: d3.format('~f'),
    heights: ({ trend, scans }) => [...trend.flatMap((p) => [p.lo, p.hi]), ...scans.map((p) => p.y)],
    paint(g, { trend, scans }, x, y) {
      const band = d3
        .area()
        .x((p) => x(p.x))
        .y0((p) => y(p.lo))
        .y1((p) => y(p.hi));
      g.append('path').attr('class', 'hd-band').style('fill', REFERENCE).attr('d', band(trend));
      drawLine(g, x, y, trend, REFERENCE);
      drawDots(g, x, y, scans, REFERENCE, 4).style('stroke', 'var(--panel)').style('stroke-width', 2);
    },
  },
  sets: {
    height: 110,
    aria: 'Working sets per week with a 4-week mean and the target line',
    yFmt: d3.format('~d'),
    refs: () => targetLine('training_volume', (sets) => `${sets} sets`),
    heights: ({ weeks }) => [0, targetOf('training_volume'), ...weeks.map((r) => r.sets)],
    paint(g, { weeks, mean, since }, x, y) {
      const width = Math.max(1, 0.7 * (x(+since + 7 * DAY) - x(since)));
      const bars = g.append('g').selectAll('rect').data(weeks).join('rect').style('fill', GRAY);
      bars.attr('x', (r) => x(r.x) - width / 2).attr('width', width);
      bars.attr('y', (r) => y(r.sets)).attr('height', (r) => Math.max(0, y(0) - y(r.sets)));
      drawLine(g, x, y, mean('sets'), REFERENCE);
    },
  },
  prot: {
    height: 100,
    aria: 'Protein in grams per kilogram per day, weekly means and a 4-week mean',
    yFmt: d3.format('.1f'),
    heights: ({ weekly }) => weekly('protein_g_kg').map((p) => p.y),
    paint(g, { weekly, mean }, x, y) {
      drawDots(g, x, y, weekly('protein_g_kg'), GRAY, 2);
      drawLine(g, x, y, mean('protein_g_kg'), REFERENCE);
    },
  },
  net: {
    height: 140,
    dates: true,
    aria: 'Net energy in kcal per day: what the weight trend implies, and intake minus Apple’s burn estimate',
    yFmt: (v) => (v > 0 ? '+' : '') + d3.format(',~d')(v),
    refs: () => [{ y: 0, label: '' }],
    heights: ({ weekly, mean }) => [0, ...[...weekly('net_scale'), ...mean('net_apple')].map((p) => p.y)],
    paint(g, { weekly, mean }, x, y) {
      drawLine(g, x, y, mean('net_apple'), GRAY, { width: 1.5, dashed: true });
      drawLine(g, x, y, weekly('net_scale'), REFERENCE);
    },
  },
};

dash.draw('ch_ld', (el) => {
  if (missing(el, ['energy_weekly', 'dexa_trend', 'dexa_scans', 'protocols'], true)) return;
  drawPanel(el, el.dataset.p, shownData());
});

// The weeks and the scans in the picked range
function shownData() {
  const all = getRows('energy_weekly').map((r) => ({ ...r, x: new Date(+parseDate(r.week) + 3.5 * DAY) }));
  const scans = pointsOf(getRows('dexa_scans'), 'lean_tissue_lbs_normalized').filter((p) => p.y !== null);
  const end = new Date(Math.max(+all.at(-1).x + 3.5 * DAY, scans.at(-1).x));
  const picked = dash.picked('rng-lean'); // a date, or a number of days
  const since = picked.includes('-') ? parseDate(picked) : new Date(end - picked * DAY);
  const shown = (p) => p.x >= since && p.x <= end;

  // the mean of a week and the three before it, once two of them have a value
  const mean = (field) =>
    all
      .map((r, i) => {
        const values = all.slice(Math.max(0, i - 3), i + 1).map((q) => numberOrNull(q[field]));
        const known = values.filter((v) => v !== null);
        return { x: r.x, y: known.length >= 2 ? d3.mean(known) : null };
      })
      .filter(shown);
  const weeks = all.filter(shown);
  const trend = getRows('dexa_trend')
    .filter((r) => r.metric === 'lean_tissue_lbs' && isNumber(r.trend))
    .map((r) => ({ x: parseDate(r.date), y: r.trend, lo: r.lo95, hi: r.hi95 }));
  return {
    since,
    end,
    weeks,
    mean,
    weekly: (field) => weeks.map((r) => ({ x: r.x, y: numberOrNull(r[field]) })),
    scans: scans.filter(shown),
    trend: trend.filter(shown),
    all: { weeks: all, scans, trend }, // for the crosshair, which also needs what lies just outside
  };
}

function drawPanel(el, name, data) {
  const { height, aria, yFmt, refs, heights, paint, dates } = PANELS[name];
  const values = heights(data).filter(isNumber);
  if (!values.length) {
    emptyNote(el, 'No data in this range.');
    return;
  }
  const { svg, tip, W, H } = chartFrame(el, height);
  const [left, right, top, bottom] = [LEFT, W - RIGHT, 6, H - (dates ? 22 : 6)];
  const x = d3.scaleUtc([data.since, data.end], [left, right]);
  const y = d3.scaleLinear(d3.extent(values), [bottom, top]).nice(3);

  svg.attr('aria-label', aria);
  const g = svg.append('g');
  horizontalGrid(g, y.ticks(3), y, left, right, yFmt);
  const scanDays = g.append('g').attr('class', 'hd-grid').selectAll('line').data(data.scans).join('line');
  scanDays.attr('class', 'hd-scanline');
  scanDays.attr('x1', (p) => x(p.x)).attr('x2', (p) => x(p.x));
  scanDays.attr('y1', top).attr('y2', bottom);
  if (dates) drawDates(g, x, H - 6);
  if (refs) referenceLines(g, refs(), y, left, right);
  paint(g, data, x, y);

  const cross = g.append('line').attr('class', 'hd-cross').attr('y1', top).attr('y2', bottom).style('opacity', 0);
  open.set(name, { x, cross, tip });
  const hideAll = () => open.forEach((panel) => hide(panel.cross, panel.tip));
  const hover = svg.append('rect').style('fill', 'transparent');
  hover.attr('x', left).attr('y', top);
  hover.attr('width', right - left).attr('height', bottom - top);
  hover.on('pointerleave', hideAll).on('pointermove', (event) => {
    const [px, py] = d3.pointer(event);
    const time = x.invert(px);
    const lines = describeWeek(data, time);
    hideAll();
    if (!lines) return;
    open.forEach((panel) => panel.cross.attr('x1', panel.x(time)).attr('x2', panel.x(time)).style('opacity', 1));
    showTip(tip, el, px, py, lines);
  });
}

function drawDates(g, x, y) {
  const [left, right] = x.range();
  const long = x.domain()[1] - x.domain()[0] > 400 * DAY;
  const dates = x.ticks(Math.max(2, Math.min(7, Math.floor((right - left) / 80))));
  const labels = g.append('g').attr('class', 'hd-axis').selectAll('text').data(dates).join('text');
  labels
    .attr('x', x)
    .attr('y', y)
    .attr('text-anchor', 'middle')
    .text(d3.utcFormat(long ? '%b %Y' : '%b %-d'));
}

function drawLine(g, x, y, points, color, { width = 2, dashed = false } = {}) {
  const path = d3
    .line()
    .defined((p) => p.y !== null)
    .x((p) => x(p.x))
    .y((p) => y(p.y));
  const line = g.append('path').attr('class', 'hd-line').attr('d', path(points));
  line
    .style('stroke', color)
    .style('stroke-width', width)
    .style('stroke-dasharray', dashed ? '4 3' : null);
}

function drawDots(g, x, y, points, color, r) {
  const known = points.filter((p) => p.y !== null);
  const dots = g.append('g').selectAll('circle').data(known).join('circle').attr('r', r).style('fill', color);
  return dots.attr('cx', (p) => x(p.x)).attr('cy', (p) => y(p.y));
}

// What the crosshair shows for a week
function describeWeek({ all: { weeks, trend, scans } }, time) {
  const week = weeks[d3.bisector((r) => r.x).center(weeks, time)];
  if (!week || Math.abs(week.x - time) > 7 * DAY) return null;
  const lean = trendAt(trend, time);
  const scan = scans.find((p) => Math.abs(p.x - time) <= 7 * DAY);
  const show = (field, format = num, decimals = 0) => (isNumber(week[field]) ? format(week[field], decimals) : '—');
  return [
    `Week of ${longDate(week.week)}`,
    `Lean trend: ${lean === null ? '—' : `${num(lean, 1)} lb`}${scan ? ` · scan ${num(scan.y, 1)} lb (${shortDate(scan.x)})` : ''}`,
    `Working sets: ${show('sets')} (legs ${show('legs_sets')})`,
    `Protein: ${isNumber(week.protein_g_kg) ? `${show('protein_g_kg', num, 2)} g/kg` : '—'}`,
    `Intake ${show('kcal_in')} · Apple burn ${show('burn_kcal')} kcal/day`,
    `Net: scale ${show('net_scale', signed)} · Apple ${show('net_apple', signed)} kcal/day`,
  ];
}

// The trend between two scans, on a straight line
function trendAt(trend, time) {
  if (!trend.length || time < trend[0].x || time > trend.at(-1).x) return null;
  return d3.scaleLinear(
    trend.map((p) => p.x),
    trend.map((p) => p.y),
  )(time);
}

// ---------- each half-year ----------

const HALF_YEAR_COLUMNS = [
  ['sets_wk', 1],
  ['legs_sets_wk', 1],
  ['arms_sets_wk', 1],
  ['protein_g_kg', 2],
  ['kcal_in', 0],
  ['burn_kcal', 0],
  ['net_scale', 0],
  ['net_apple', 0],
  ['lean_change', 2],
  ['legs_change', 2],
  ['arms_change', 2],
  ['fat_change', 2],
  ['n_scans', 0],
];

// A net or a change shows its sign
const showsSign = (field) => /^net_|change/.test(field);
const cellText = (field, value, decimals) => (isNumber(value) ? (showsSign(field) ? signed : num)(value, decimals) : '—');

dash.draw('t_lean_blocks', (el) => {
  if (missing(el, ['lean_blocks'], true)) return;
  el.replaceChildren(
    ...getRows('lean_blocks')
      .toReversed()
      .map((r) => {
        const isWhole = /-(06-30|12-31)$/.test(r.end);
        const tr = make('tr');
        addCell(tr, isWhole ? r.block : `${r.block} (to ${shortDate(r.end)})`);
        HALF_YEAR_COLUMNS.forEach(([field, decimals]) => {
          const td = addCell(tr, cellText(field, r[field], decimals), 'hd-r');
          if (r[field.replace('_change', '_clear')] === true) td.classList.add('hd-strong');
        });
        return tr;
      }),
  );
});

// ---------- each scan interval ----------

const INTERVAL_COLUMNS = [
  ['days', 0],
  ['lean_change_norm', 2],
  ['fat_change_norm', 2],
  ['sets_wk', 1],
  ['legs_sets_wk', 1],
  ['arms_sets_wk', 1],
  ['leg_sessions_wk', 2],
  ['protein_g_kg', 2],
  ['kcal', 0],
  ['burn_kcal', 0],
  ['net_kcal_scale', 0],
  ['net_kcal_apple', 0],
  ['weight_trend_change', 2],
  ['steps', 0],
  ['sleep_min', 'hm'],
  ['hrv_ms', 1],
  ['satfat_g', 1],
  ['fiber_g', 1],
];
const BEATS_NOISE = { lean_change_norm: 'lean_beats', fat_change_norm: 'fat_beats' };

dash.draw('t_windows_dexa', (el) => {
  if (missing(el, ['windows_dexa'], true)) return;
  const newest = newestFirst(getRows('windows_dexa'), 'scan_date');
  const rows = dash.picked('win-all') ? newest : newest.slice(0, 12);
  el.replaceChildren(
    ...rows.map((r) => {
      const tr = make('tr');
      addCell(tr, longDate(r.scan_date));
      INTERVAL_COLUMNS.forEach(([field, format]) => {
        const text = format === 'hm' ? hoursMinutes(r[field]) : cellText(field, r[field], format);
        const td = addCell(tr, text, 'hd-r');
        if (r[BEATS_NOISE[field]]) td.classList.add('hd-strong');
      });
      return tr;
    }),
  );
});
