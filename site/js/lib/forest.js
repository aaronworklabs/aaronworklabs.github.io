// Forest charts: one row per estimate, a dot for the effect and a line for its 95% range.
import { GRAY, REFERENCE, chartFrame, hide, showTip, widestLabel } from './charts.js';
import { emptyNote } from './dom.js';
import { isNumber } from './format.js';

const textWidth = (text) => text.node().getComputedTextLength();
const isNarrow = (el) => (el.clientWidth || 600) < 560; // each label then sits above its line

// rows: [{ label, effect, ci_lo, ci_hi, verdict, tip }]; o: { aria, empty, fmt }
export function forestPlot(el, rows, o) {
  if (!rows.length) {
    emptyNote(el, o.empty || 'Not enough nights for this outcome yet.');
    return;
  }
  const narrow = isNarrow(el);
  const height = narrow ? 46 : 34;
  const estimates = rows.map((r) => ({ ...r, value: r.effect, lo: r.ci_lo, hi: r.ci_hi }));
  const chart = axes(el, estimates, { ...o, narrow, top: 6, bottom: 6 + rows.length * height, below: 26 });
  const g = chart.svg.append('g');
  estimates.forEach((r, i) => {
    estimate(chart, g, r, {
      y: 6 + i * height,
      height,
      labelAt: 14,
      lineAt: 32,
      color: r.verdict === 'clear' ? REFERENCE : GRAY,
    });
  });
}

// The same with headings, and every change turned so that right is better.
// groups: [{ label, rows: [{ label, g: the turned change, lo, hi, verdict, tip, n }] }]
// o: { aria, empty, fmt, note, nights: true for a column with each row's n, fitHeight(): how tall it may grow }
// A filled dot is a clear effect, a ring a suggestive one, a gray dot no clear effect.
export function groupedForest(el, groups, o) {
  const filled = groups.filter((group) => group.rows.length);
  if (!filled.length) {
    emptyNote(el, o.empty || 'No estimates for this measure.');
    return;
  }
  const rows = filled.flatMap((group) => [
    ...(group.label ? [{ heading: group.label }] : []),
    ...group.rows.map((r) => ({ ...r, value: r.g })),
  ]);
  const narrow = isNarrow(el);
  const nights = o.nights && !narrow ? 92 : 0; // the column's width
  const [headingHeight, rowHeight] = heightsFor(rows, narrow, o);
  const bottom = Math.round(4 + d3.sum(rows, (r) => (r.heading ? headingHeight : rowHeight)));
  const twoLines = o.note && (narrow || o.noteBelow); // noteBelow is set on the redraw, when the note didn't fit
  const chart = axes(el, rows, { ...o, narrow, nights, top: 4, bottom, below: twoLines ? 58 : 44 });
  const { svg, x, W, H } = chart;

  const captions = svg.append('g').attr('class', 'hd-axis');
  const caption = (at, y, anchor, text) =>
    captions.append('text').attr('x', at).attr('y', y).attr('text-anchor', anchor).text(text);
  caption(x(0) - 8, twoLines ? H - 24 : H - 8, 'end', '← worse');
  const better = caption(x(0) + 8, twoLines ? H - 24 : H - 8, 'start', 'better →');
  if (o.note) {
    const note = caption(W - 14, H - 8, 'end', o.note).attr('class', 'lv-note');
    const [captionEnd, noteStart] = [x(0) + 8 + textWidth(better), W - 14 - textWidth(note)];
    if (!twoLines && noteStart < captionEnd) {
      groupedForest(el, groups, { ...o, noteBelow: true });
      return;
    }
  }

  const g = svg.append('g');
  let y = 4;
  rows.forEach((r, i) => {
    if (r.heading) {
      heading(g, r.heading, y, headingHeight, W);
      if (nights && i === 0) headingText(g, 'n, nights', W - 2, y + headingHeight / 2 + 3).attr('text-anchor', 'end');
      y += headingHeight;
      return;
    }
    const color = r.verdict === 'no clear effect' ? GRAY : REFERENCE;
    const label = narrow && r.n ? `${r.label} · n ${r.n}` : r.label;
    const place = { y, height: rowHeight, labelAt: 13, lineAt: 30 };
    estimate(chart, g, { ...r, label }, { ...place, color, ring: r.verdict === 'suggestive' });
    if (nights && r.n) rowLabel(g, r.n, { x: W - 2, y: y + rowHeight / 2, anchor: 'end' });
    y += rowHeight;
  });
}

// [heading, row]: rows with a nights column sit closer, and grow to fill the height there is
function heightsFor(rows, narrow, { nights, fitHeight }) {
  if (narrow) return [28, 42];
  const [headingHeight, rowHeight] = nights ? [24, 26] : [26, 28];
  const room = fitHeight?.();
  if (!room) return [headingHeight, rowHeight];
  const headings = rows.filter((r) => r.heading).length;
  const share = (room - 48 - headings * headingHeight) / (rows.length - headings);
  return [headingHeight, Math.max(rowHeight, Math.min(share, 44))];
}

function heading(g, text, y, height, W) {
  const line = g.append('line').attr('class', 'lv-sep').attr('x1', 0).attr('x2', W);
  line.attr('y1', y + 2).attr('y2', y + 2);
  headingText(g, text, 0, y + height / 2 + 3);
}

const headingText = (g, text, x, y) =>
  g.append('text').attr('class', 'lv-h').attr('x', x).attr('y', y).attr('dy', '0.32em').text(text);

// Two estimates per row, one above the other, such as the change in lean and in fat.
// rows: [{ label, pair: [{ value, lo, hi, color, clear }], tip }]; o: { aria }
export function pairedForest(el, rows, { aria }) {
  const height = 40;
  const estimates = rows.flatMap(({ label, pair }) => pair.map((estimate) => ({ label, ...estimate })));
  const fmt = (v) => (v > 0 ? '+' : '') + d3.format('~f')(v);
  const chart = axes(el, estimates, { aria, fmt, narrow: false, top: 6, bottom: 6 + rows.length * height, below: 26 });
  const { svg, tip, x, W, left } = chart;
  const g = svg.append('g');
  rows.forEach(({ label, pair, tip: lines }, i) => {
    const top = 6 + i * height;
    const middle = top + height / 2;
    rowLabel(g, label, { x: left - 10, y: middle, anchor: 'end' });
    pair.forEach(({ value, lo, hi, color, clear }, k) => {
      const at = middle + (k ? 7 : -7);
      rangeLine(g, x, { lo, hi, at, color });
      const dot = g.append('circle').attr('cx', x(value)).attr('cy', at);
      dot
        .attr('r', clear ? 5.5 : 4.5)
        .style('fill', clear ? color : 'var(--panel)')
        .style('stroke', color)
        .style('stroke-width', 2);
    });
    hoverRow(g, { el, tip, W, y: top, height, lines });
  });
}

// ---------- parts ----------

// The frame, the vertical grid, the zero line and the axis under the rows
function axes(el, rows, { aria, fmt, narrow, nights = 0, top, bottom, below }) {
  el.style.minHeight = '0'; // exactly as tall as its rows
  const { svg, tip, W, H } = chartFrame(el, bottom + below);
  svg.attr('aria-label', aria || '');
  const estimates = rows.filter((r) => !r.heading);
  const widest = narrow
    ? 0
    : widestLabel(
        svg,
        estimates.map((r) => r.label),
      );
  const left = narrow ? 8 : Math.min(Math.ceil(Math.max(8, widest)) + 14, Math.round((W - nights) / 2));
  const furthest = d3.max(estimates, (r) => d3.max([r.lo, r.hi, r.value], (v) => Math.abs(+v || 0))) || 1;
  const x = d3
    .scaleLinear()
    .domain([-furthest * 1.08, furthest * 1.08])
    .range([left, W - 14 - nights])
    .nice();

  const grid = svg.append('g').attr('class', 'hd-grid').selectAll('line').data(x.ticks(4)).join('line');
  grid.attr('x1', x).attr('x2', x).attr('y1', top).attr('y2', bottom);
  svg.append('line').attr('class', 'hd-zero').attr('x1', x(0)).attr('x2', x(0)).attr('y1', top).attr('y2', bottom);
  const axis = d3
    .axisBottom(x)
    .ticks(4)
    .tickFormat(fmt || withSign)
    .tickSizeOuter(0);
  svg.append('g').attr('class', 'hd-axis').attr('transform', `translate(0,${bottom})`).call(axis).select('.domain').remove();
  return { el, svg, tip, x, W, H, left, narrow };
}

const withSign = (v) => (v > 0 ? '+' : '') + d3.format('.2~f')(v);

function estimate({ el, tip, x, W, left, narrow }, g, r, { y, height, labelAt, lineAt, color, ring }) {
  const middle = y + (narrow ? lineAt : height / 2);
  if (narrow) rowLabel(g, r.label, { x: 0, y: y + labelAt, anchor: 'start' });
  else rowLabel(g, r.label, { x: left - 10, y: middle, anchor: 'end' });
  if (isNumber(r.lo) && isNumber(r.hi)) rangeLine(g, x, { lo: +r.lo, hi: +r.hi, at: middle, color });
  if (isNumber(r.value)) {
    const dot = g.append('circle').attr('cx', x(+r.value)).attr('cy', middle);
    dot
      .attr('r', r.verdict === 'clear' ? 6 : 5)
      .style('fill', ring ? 'var(--panel)' : color)
      .style('stroke', ring ? color : 'var(--panel)')
      .style('stroke-width', 2);
  }
  hoverRow(g, { el, tip, W, y, height, lines: [r.label, ...(r.tip || [])] });
}

function rowLabel(g, text, { x, y, anchor }) {
  const label = g.append('text').attr('class', 'hd-pt-l').text(text);
  label.attr('x', x).attr('y', y);
  label.attr('dy', '0.32em').attr('text-anchor', anchor);
}

function rangeLine(g, x, { lo, hi, at, color }) {
  const line = g.append('line').attr('class', 'hd-ci').style('stroke', color);
  line.attr('x1', x(lo)).attr('x2', x(hi)).attr('y1', at).attr('y2', at);
}

function hoverRow(g, { el, tip, W, y, height, lines }) {
  const hover = g.append('rect').attr('x', 0).attr('y', y).attr('width', W).attr('height', height).style('fill', 'transparent');
  hover.on('pointerleave', () => hide(tip)).on('pointermove', (event) => showTip(tip, el, ...d3.pointer(event, el), lines));
}
