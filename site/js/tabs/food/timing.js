// Food: coffee, last food and bedtime against sleep.
import { COLORS, REFERENCE, axisWidth, chartFrame, hide, horizontalGrid, showTip } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { addCell, emptyNote, encodeValue, make, mark, tile } from '../../lib/dom.js';
import { effectRow, nightEffect, tickFor } from '../../lib/effects.js';
import { forestPlot } from '../../lib/forest.js';
import { DAY, clockTime, isNumber, num, numberOrNull, parseDate, signed } from '../../lib/format.js';

// ---------- a typical day ----------

const DAY_TIMES = [
  ['Wake', 'wake_h'],
  ['First coffee', 'first_caf_h'],
  ['First food', 'first_food_h'],
  ['Last food', 'last_food_h'],
  ['In bed', 'bed_h'],
];

dash.draw('tm_tiles', (el) => {
  if (missing(el, ['timing_daily'], true)) return;
  const days = getRows('timing_daily');
  const since = d3.max(days, (r) => parseDate(r.date)) - 55 * DAY;
  const recent = days.filter((r) => parseDate(r.date) >= since);
  const median = (field) => d3.median(recent, (r) => numberOrNull(r[field]));
  const from = `last 8 weeks, ${recent.length} home days`;
  el.replaceChildren(
    ...DAY_TIMES.map(([label, field]) => tile(`${label}, median`, clockTime(median(field)), '', from)),
    tile('Last food to bed, median', num(median('food_to_bed_h'), 1), 'h', from),
  );
});

// ---------- what the clock did to the night: a chart for each of three times ----------

const CLOCKS = [
  {
    measure: 'bed',
    title: 'Bedtime',
    note: 'All years',
    bins: ['<11:30', '11:30', '12:00', '12:30', '1:00', '1:30', '2:00', '2:30+'],
  },
  {
    measure: 'food',
    title: 'Last food of the day',
    note: 'Cronometer days, bedtime held level',
    bins: ['<7:30', '7:30', '8:30', '9:30', '10:30+'],
  },
  {
    measure: 'caf',
    title: 'First caffeine after waking',
    note: 'Cronometer days, bedtime and wake time held level',
    bins: ['<45m', '45m', '75m', '105m', '150m+'],
  },
];

dash.draw('ch_tc', (el) => {
  if (missing(el, ['timing_curve'])) return;
  const outcome = dash.picked('tc-outcome');
  const rows = getRows('timing_curve').filter((r) => r.outcome === outcome && isNumber(r.effect));
  el.style.minHeight = '0';
  if (!rows.length) {
    emptyNote(el, 'No estimates for this measure.');
    return;
  }
  const limit = 1.05 * (d3.max(rows, (r) => Math.max(Math.abs(r.ci_lo), Math.abs(r.ci_hi))) || 1); // the same for all three
  const stacked = (el.clientWidth || 700) < 620;
  const panels = make('div', 'tc-row');
  el.replaceChildren(panels);
  CLOCKS.forEach((clock, i) => {
    const times = d3.sort(
      rows.filter((r) => r.measure === clock.measure),
      (r) => +r.bin,
    );
    if (!times.length) return;
    const box = make('div');
    const panel = make('div', 'tc-p');
    panel.style.flex = stacked ? '1 1 100%' : `${times.length} 1 0`;
    panel.append(make('div', 'tc-t', clock.title), make('div', 'tc-s', clock.note), box);
    panels.append(panel);
    drawClock(box, clock, times, { limit, explain: i === 0 });
  });
});

function drawClock(box, clock, times, { limit, explain }) {
  const { svg, tip, W, H } = chartFrame(box, 196);
  const [{ outcome_label: outcome, unit }] = times;
  const format = tickFor(unit);
  const y = d3.scaleLinear().domain([-limit, limit]).nice();
  const [left, right, top, bottom] = [axisWidth(svg, y.ticks(4), format), W - 6, 16, H - 22];
  y.range([bottom, top]);
  const x = d3.scaleBand().domain(times.keys()).range([left, right]).padding(0.2);

  svg.attr('aria-label', `${outcome} against a typical night, by ${clock.title.toLowerCase()}, with 95% ranges`);
  const g = svg.append('g');
  horizontalGrid(g, y.ticks(4), y, left, right, format);
  g.append('line').attr('class', 'hd-zero').attr('x1', left).attr('x2', right).attr('y1', y(0)).attr('y2', y(0));
  if (explain) write(g, 'hd-ref-l', 'typical night', right, y(0) - 4, 'end');

  const every = x.bandwidth() < 34 ? 2 : 1; // label every other time when they are narrow
  times.forEach((r, i) => {
    const center = x(i) + x.bandwidth() / 2;
    drawEstimate(g, r, center, y);
    if ((times.length - 1 - i) % every === 0) write(g, 'hd-axis-t', clock.bins[r.bin] || r.bin_label, center, H - 6, 'middle');
    const hover = g.append('rect').style('fill', 'transparent');
    hover.attr('x', x(i) - 2).attr('y', top);
    hover.attr('width', x.bandwidth() + 4).attr('height', bottom - top);
    hover
      .on('pointerleave', () => hide(tip))
      .on('pointermove', (event) => showTip(tip, box, ...d3.pointer(event, box), describeTime(clock, r)));
  });
}

const write = (g, className, text, x, y, anchor) =>
  g.append('text').attr('class', className).attr('x', x).attr('y', y).attr('text-anchor', anchor).text(text);

// A dot with its 95% range; a ring for the time kept over the last 8 weeks
function drawEstimate(g, r, center, y) {
  const range = g.append('line').attr('class', 'hd-ci').style('stroke', COLORS[0]);
  range.attr('x1', center).attr('x2', center).attr('y1', y(r.ci_lo)).attr('y2', y(r.ci_hi));
  const dot = g.append('circle').attr('cx', center).attr('cy', y(r.effect));
  if (r.usual) {
    dot.attr('r', 6).style('fill', 'var(--panel)').style('stroke', REFERENCE).style('stroke-width', 2.5);
    write(g, 'hd-ref-l', 'you now', center, Math.max(10, y(r.ci_hi) - 5), 'middle');
  } else dot.attr('r', 5).style('fill', COLORS[0]).style('stroke', 'var(--panel)').style('stroke-width', 2);
}

function describeTime({ title }, r) {
  const show = (v) => nightEffect(v, r.unit);
  return [
    `${title}: ${r.bin_label}`,
    `${r.outcome_label}: ${show(r.effect)} against a typical night (95% ${show(r.ci_lo)} to ${show(r.ci_hi)})`,
    `${num(r.n, 0)} nights`,
    ...(r.usual ? ['Where you have been over the last 8 weeks'] : []),
  ];
}

// ---------- each timing measure against the night ----------

const TIMING_LONG = {
  bed_h: 'Each hour later to bed',
  food_to_bed_h: 'Each extra hour between last food and bed',
  first_food_h: 'Each hour later for the first food',
  window_h: 'Each extra hour of eating window',
  caf_after_wake_h: 'Each extra hour from waking to first coffee',
  last_caf_h: 'Each hour later for the last caffeinated drink',
  caf2: 'A second caffeinated drink that day (vs one)',
};

dash.draw('ch_tm_fx', (el) => {
  if (missing(el, ['timing_effects'], true)) return;
  const o = dash.picked('tm-outcome');
  const order = Object.keys(TIMING_LONG);
  const rows = getRows('timing_effects')
    .filter((r) => r.kind === 'model' && r.outcome === o)
    .sort((a, b) => order.indexOf(a.exposure) - order.indexOf(b.exposure))
    .map((r) => effectRow(r, (q) => TIMING_LONG[q.exposure] || q.exposure_label));
  forestPlot(el, rows, { aria: 'Change in the chosen outcome per unit of each timing measure, with 95% intervals' });
});

const TIMING_NAME = {
  bed_h: 'Bedtime',
  food_to_bed_h: 'Last food to bed',
  first_food_h: 'First food',
  window_h: 'Eating window',
  caf_after_wake_h: 'Waking to first coffee',
  last_caf_h: 'Last caffeinated drink',
  caf2: 'Caffeinated drinks',
};

dash.draw('t_tm_bins', (el) => {
  if (missing(el, ['timing_effects'], true)) return;
  const o = dash.picked('tm-outcome');
  const B = getRows('timing_effects').filter((r) => r.kind === 'bin' && r.outcome === o);
  el.replaceChildren(
    ...Object.keys(TIMING_LONG)
      .filter((e) => B.some((r) => r.exposure === e))
      .map((e) => {
        const g = d3.sort(
          B.filter((r) => r.exposure === e),
          (r) => +r.bin,
        );
        const tr = make('tr');
        addCell(tr, TIMING_NAME[e] || e);
        g.forEach((r) => {
          const td = make('td', 'hd-r');
          td.append(
            mark('timing_effects', 'effect', `id=${encodeValue(r.id)}`, signed(r.effect, 1)),
            make('span', 'hd-u', ` ${r.bin_label}`),
          );
          tr.append(td);
        });
        return tr;
      }),
  );
});
