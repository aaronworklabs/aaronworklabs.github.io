// A scatter plot of scan intervals, with fitted lines.
//
//   points   [{ x, y, color, row }]: a dot each, larger for a longer interval (row.days)
//   fits     [{ fit, color }]: a line with its 95% range, dashed unless the link is clear
//   xMin     where the x axis may start at the lowest
//   height, aria, xFmt, describe(row): the tooltip's lines
import { axisWidth, chartFrame, hide, showTip } from './charts.js';

const [RIGHT, TOP, BOTTOM] = [14, 8, 26];
const withSign = (v) => (v > 0 ? '+' : '') + d3.format('~f')(v);

export function scatterPlot(el, { points, fits, xMin = -Infinity, height, aria, xFmt, describe }) {
  const { svg, tip, W, H } = chartFrame(el, height);
  svg.attr('aria-label', aria);

  const [xLow, xHigh] = d3.extent(points, (p) => p.x);
  const pad = (xHigh - xLow) * 0.06 || 1;
  const [yLow, yHigh] = d3.extent([0, ...points.map((p) => p.y)]);
  const y = d3.scaleLinear().domain([yLow, yHigh]).nice(5);
  const left = axisWidth(svg, y.ticks(5), withSign) + 2;
  const x = d3
    .scaleLinear()
    .domain([Math.max(xMin, xLow - pad), xHigh + pad])
    .range([left, W - RIGHT])
    .nice();
  y.range([H - BOTTOM, TOP]);

  drawAxes(svg, x, y, { left, right: W - RIGHT, bottom: H - BOTTOM, xFmt });
  fits.forEach(({ fit, color }) => drawFit(svg, fit, color, x, y));
  drawDots(svg, points, x, y);

  const nearest = (px, py) => d3.least(points, (p) => Math.hypot(x(p.x) - px, y(p.y) - py));
  const hover = svg.append('rect').style('fill', 'transparent');
  hover.attr('x', left).attr('y', TOP);
  hover.attr('width', W - left - RIGHT).attr('height', H - TOP - BOTTOM);
  hover
    .on('pointerleave', () => hide(tip))
    .on('pointermove', (event) => {
      const [px, py] = d3.pointer(event);
      const point = nearest(px, py);
      if (Math.hypot(x(point.x) - px, y(point.y) - py) > 24) hide(tip);
      else showTip(tip, el, px, py, describe(point.row));
    });
}

function drawAxes(svg, x, y, { left, right, bottom, xFmt }) {
  const grid = svg.append('g').attr('class', 'hd-grid').selectAll('line').data(y.ticks(5)).join('line');
  grid.attr('x1', left).attr('x2', right).attr('y1', y).attr('y2', y);
  svg.append('line').attr('class', 'hd-zero').attr('x1', left).attr('x2', right).attr('y1', y(0)).attr('y2', y(0));

  const axis = (at, scale) =>
    svg.append('g').attr('class', 'hd-axis').attr('transform', `translate(${at})`).call(scale).select('.domain').remove();
  axis([left, 0], d3.axisLeft(y).ticks(5).tickFormat(withSign).tickSize(0));
  axis([0, bottom], d3.axisBottom(x).ticks(5).tickFormat(xFmt).tickSizeOuter(0));
}

// The model's change a month is m0 + bs · (x − x_mean) / step; v_m0, v_bs and c_ms are the variances
// and the covariance of m0 and bs, which give the 95% range
function drawFit(svg, fit, color, x, y) {
  const [low, high] = [Math.max(x.domain()[0], fit.x_min), Math.min(x.domain()[1], fit.x_max)];
  const line = d3.range(41).map((i) => {
    const at = low + ((high - low) * i) / 40;
    const steps = (at - fit.x_mean) / fit.step;
    const middle = fit.m0 + fit.bs * steps;
    const margin = 1.96 * Math.sqrt(Math.max(0, fit.v_m0 + steps * steps * fit.v_bs + 2 * steps * fit.c_ms));
    return { at, middle, lo: middle - margin, hi: middle + margin };
  });
  const [floor, ceiling] = y.domain();
  const range = d3
    .area()
    .x((p) => x(p.at))
    .y0((p) => y(Math.max(floor, p.lo)))
    .y1((p) => y(Math.min(ceiling, p.hi)));
  const path = d3
    .line()
    .x((p) => x(p.at))
    .y((p) => y(p.middle));
  svg.append('path').datum(line).attr('class', 'hd-band').style('fill', color).attr('d', range);
  const drawn = svg.append('path').datum(line).attr('class', 'hd-line').attr('d', path);
  drawn
    .style('stroke', color)
    .style('stroke-width', 2)
    .style('stroke-dasharray', fit.verdict === 'clear' ? null : '5 4');
}

function drawDots(svg, points, x, y) {
  const longest = Math.min(d3.max(points, (p) => p.row.days) || 1, 120);
  const dots = svg.append('g').selectAll('circle').data(points).join('circle');
  dots
    .attr('cx', (p) => x(p.x))
    .attr('cy', (p) => y(p.y))
    .attr('r', (p) => 2.5 + 3.5 * Math.sqrt(Math.min(p.row.days, 120) / longest));
  dots
    .style('fill', (p) => p.color)
    .style('fill-opacity', 0.75)
    .style('stroke', 'var(--panel)')
    .style('stroke-width', 1.5);
}
