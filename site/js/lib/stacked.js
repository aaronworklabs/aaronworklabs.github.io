// Stacked bars, one per period, with a legend.
//
//   keys       [{ k: a field of v, label, color, op: opacity }], from the bottom up
//   data       [{ v, xl: its label, muted, tip: the tooltip's heading, lines: its other lines, away }]
//   marks      [{ i, label }]: a line in front of bar i, for a change of source
//   awayLabel  what the wash behind a bar means: `away.frac` of that period away from home
//   height, aria, empty, yFmt
import { axisWidth, barPath, chartFrame, hide, horizontalGrid, labelBars, showTip } from './charts.js';
import { emptyNote, make, span } from './dom.js';
import { num } from './format.js';

export function stackedBars(el, o) {
  const box = make('div');
  el.replaceChildren(legend(o), box);
  const { data, keys } = o;
  if (!data.length) {
    emptyNote(box, o.empty || 'No data.');
    return;
  }

  const { svg, tip, W, H } = chartFrame(box, o.height);
  const total = (d) => d3.sum(keys, ({ k }) => +d.v[k] || 0);
  const y = d3
    .scaleLinear()
    .domain([0, d3.max(data, total) || 1])
    .nice(4);
  const yFormat = o.yFmt || ((v) => num(v, 0));
  const ticks = y.ticks(4);
  const [left, right, top, bottom] = [axisWidth(svg, ticks, yFormat), W - 10, o.marks?.length ? 14 : 8, H - 22];
  const x = d3.scaleBand().domain(data.keys()).range([left, right]).paddingInner(0.2).paddingOuter(0.1);
  y.range([bottom, top]);

  svg.attr('aria-label', o.aria || '');
  const g = svg.append('g');
  washAway(g, data, x, top, bottom); // first, so that the grid and the bars sit over it
  horizontalGrid(g, ticks, y, left, right, yFormat);
  data.forEach((d, i) => drawBar(g.append('g'), d, keys, x(i), x.bandwidth(), y));
  (o.marks || []).forEach((mark) => drawMark(g, mark, x, top, bottom));
  labelBars(g, data, x, H - 6);

  const hover = g.append('g').selectAll('rect').data(data).join('rect');
  hover
    .attr('x', (d, i) => x(i) - 2)
    .attr('width', x.bandwidth() + 4)
    .attr('y', top)
    .attr('height', bottom - top)
    .style('fill', 'transparent')
    .on('pointerleave', () => hide(tip))
    .on('pointermove', (event, d) => showTip(tip, box, ...d3.pointer(event, box), [d.tip, ...d.lines]));
}

function legend({ keys, awayLabel }) {
  const line = make('div', 'hd-legend');
  keys.forEach(({ label, color, op }) => {
    const swatch = make('i', 'zn-sw');
    swatch.style.background = color;
    swatch.style.opacity = op;
    line.append(span(swatch, label));
  });
  if (awayLabel) line.append(span(make('i', 'zn-sw tv-sw'), awayLabel));
  return line;
}

function drawBar(g, { v, muted }, keys, left, width, y) {
  if (muted) g.style('opacity', 0.45);
  const parts = keys.map((key) => ({ ...key, value: +v[key.k] || 0 })).filter((part) => part.value > 0);
  const gap = width >= 6 ? 2 : 1;
  let sum = 0;
  parts.forEach(({ value, color, op }, i) => {
    const base = y(sum) - (i ? gap : 0);
    sum += value;
    const height = base - y(sum);
    if (height < 0.5) return;
    const path = barPath(left, base, width, height, i === parts.length - 1);
    g.append('path').style('fill', color).style('fill-opacity', op).attr('d', path);
  });
}

// Neighboring periods away join into one band
function washAway(g, data, x, top, bottom) {
  const margin = (x.step() - x.bandwidth()) / 2;
  data.forEach((d, i) => {
    if (!(d.away?.frac > 0)) return;
    const band = g.append('rect').attr('class', 'tv-band');
    band.attr('x', x(i) - margin).attr('width', x.step());
    band.attr('y', top).attr('height', bottom - top);
    band.style('fill-opacity', 0.06 + 0.12 * d.away.frac);
  });
}

function drawMark(g, { i, label }, x, top, bottom) {
  const at = x(i) - (x.step() - x.bandwidth()) / 2;
  const line = g.append('line').attr('class', 'hd-ref');
  line
    .attr('x1', at)
    .attr('x2', at)
    .attr('y1', top - 10)
    .attr('y2', bottom);
  const text = g.append('text').attr('class', 'hd-ref-l').text(label);
  text.attr('x', at + 4).attr('y', top - 2);
  text.attr('text-anchor', 'start');
}
