// Charts drawn with d3. Each one fills its element, takes its colors from the theme and supports inspection by pointer or keyboard.
import { chartCursor, isChartPoint, timeline } from './chart-cursor.js';
import { dash } from './dash.js';
import { gateRow, getRows, missing } from './data.js';
import { emptyNote } from './dom.js';
import { DAY, blank, longDate, num, parseDate } from './format.js';

export const COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `var(--series-${n})`);
export const GRAY = 'var(--chart-muted)';
export const REFERENCE = 'var(--chart-reference)';

const drawn = (points) => points.filter(isChartPoint);

// ---------- parts ----------

// An svg that fills its element, with a tooltip box beside it
export function chartFrame(el, height = 200) {
  el.replaceChildren();
  el.style.position = 'relative';
  const W = Math.max(240, el.clientWidth || 320);
  const svg = d3
    .select(el)
    .append('svg')
    .attr('width', '100%')
    .attr('height', height)
    .attr('viewBox', `0 0 ${W} ${height}`)
    .attr('role', 'img');
  const tip = d3.select(el).append('div').attr('class', 'hd-tip').style('opacity', 0);
  return { svg, tip, W, H: height };
}

export function showTip(tip, el, x, y, lines) {
  tip.selectAll('*').remove();
  lines.forEach((line, i) =>
    tip
      .append('div')
      .attr('class', i ? 'hd-tip-r' : 'hd-tip-h')
      .text(line),
  );
  const width = tip.node().offsetWidth || 120;
  tip
    .style('left', `${Math.max(0, Math.min(x + 12, el.clientWidth - width - 4))}px`)
    .style('top', `${Math.max(0, y - 10)}px`)
    .style('opacity', 1);
}

export const hide = (...parts) => parts.forEach((p) => p.style('opacity', 0));

// How wide the widest label is, in px
export function widestLabel(svg, labels) {
  const probe = svg.append('g').attr('class', 'hd-axis');
  const width = d3.max(labels, (label) => probe.append('text').text(label).node().getComputedTextLength());
  probe.remove();
  return width || 0;
}

// The room those values need
export const axisWidth = (svg, ticks, format) =>
  Math.ceil(
    widestLabel(
      svg,
      ticks.map((v) => format(v)),
    ),
  ) + 8;

// Every date, or every nth one when their labels would run into each other
function withRoom(svg, dates, format, width) {
  const widest = widestLabel(svg, dates.map(format));
  const step = Math.max(1, Math.ceil((widest * dates.length) / width));
  return dates.filter((d, i) => i % step === 0);
}

// Lines across the chart, each with its value on the left
export function horizontalGrid(g, ticks, y, x0, x1, format) {
  const lines = g.append('g').attr('class', 'hd-grid').selectAll('line').data(ticks).join('line');
  lines.attr('x1', x0).attr('x2', x1).attr('y1', y).attr('y2', y);
  const labels = g.append('g').attr('class', 'hd-axis').selectAll('text').data(ticks).join('text');
  labels
    .attr('x', x0 - 6)
    .attr('y', (v) => y(v) + 4)
    .attr('text-anchor', 'end')
    .text(format);
}

// Reference lines whose labels never sit on top of each other: [{ y, label }]
export function referenceLines(g, refs, y, x0, x1) {
  const placed = [];
  const taken = (at, anchor) => placed.some((p) => p.anchor === anchor && Math.abs(p.at - at) < 13);
  d3.sort(refs || [], (r) => y(r.y)).forEach((r) => {
    g.append('line').attr('class', 'hd-ref').attr('x1', x0).attr('x2', x1).attr('y1', y(r.y)).attr('y2', y(r.y));
    if (!r.label) return;
    let at = y(r.y) - 4;
    let anchor = 'end';
    if (taken(at, anchor)) at = y(r.y) + 12;
    if (taken(at, anchor)) [at, anchor] = [y(r.y) - 4, 'start'];
    placed.push({ at, anchor });
    g.append('text')
      .attr('class', 'hd-ref-l')
      .attr('x', anchor === 'end' ? x1 : x0 + 4)
      .attr('y', at)
      .attr('text-anchor', anchor)
      .text(r.label);
  });
}

// ---------- lines and dots over time ----------

// A point is { x: Date, y: number or null, r: the row behind it, wk: its Monday, for weekly points }.
//
//   series   [{ name, pts, color, dashed, width, fmt }]        lines
//   points   [{ name, pts, color, hollow, r, fmt }]            dots
//   refs     [{ y, label }]                                    reference lines
//   band     { name, pts: [{ x, lo, hi }], color, fmt }        a shaded range
//   height, aria, empty, xDomain, y0 (start at zero), yFmt, yTicks, tipFmt
//   snap     how many days from the pointer a point may be; tipRow(row) adds lines to the tooltip
export function lineChart(el, o) {
  const { svg, tip, W, H } = chartFrame(el, o.height);
  const tracks = [...(o.series || []), ...(o.points || [])];
  const all = tracks.flatMap((t) => drawn(t.pts));
  const band = o.band ? o.band.pts.filter((p) => p.lo !== null && p.hi !== null) : [];
  if (!all.length) {
    emptyNote(el, o.empty || 'No data in this range.');
    return;
  }

  const x = d3.scaleUtc().domain(o.xDomain || d3.extent([...all, ...band], (p) => p.x));
  const heights = [
    ...all.map((p) => p.y),
    ...band.flatMap((p) => [p.lo, p.hi]),
    ...(o.refs || []).map((r) => r.y),
    ...(o.y0 ? [0] : []),
  ];
  const y = d3.scaleLinear().domain(d3.extent(heights)).nice(4);
  const yFormat = o.yFmt || d3.format('~s');
  const ticks = o.yTicks ? o.yTicks(y.domain()) : y.ticks(4);
  const [left, right, top, bottom] = [axisWidth(svg, ticks, yFormat), W - 12, 8, H - 22];
  x.range([left, right]);
  y.range([bottom, top]);

  svg.attr('aria-label', o.aria || '');
  const g = svg.append('g');
  horizontalGrid(g, ticks, y, left, right, yFormat);
  const months = x.domain()[1] - x.domain()[0] > 400 * DAY;
  const dateLabel = d3.utcFormat(months ? '%b %Y' : '%b %-d');
  const dates = x.ticks(Math.max(2, Math.min(6, Math.floor((right - left) / 80))));
  const xLabels = g.append('g').attr('class', 'hd-axis').selectAll('text');
  xLabels
    .data(withRoom(svg, dates, dateLabel, right - left))
    .join('text')
    .attr('x', x)
    .attr('y', H - 6)
    .attr('text-anchor', 'middle')
    .text(dateLabel);

  if (band.length) {
    const area = d3
      .area()
      .x((p) => x(p.x))
      .y0((p) => y(p.lo))
      .y1((p) => y(p.hi));
    g.append('path')
      .datum(band)
      .attr('class', 'hd-band')
      .style('fill', o.band.color || COLORS[0])
      .attr('d', area);
  }
  referenceLines(g, o.refs, y, left, right);
  (o.points || []).forEach((t) => {
    const color = t.color || GRAY;
    const dots = g.append('g').selectAll('circle').data(drawn(t.pts)).join('circle');
    dots
      .attr('cx', (p) => x(p.x))
      .attr('cy', (p) => y(p.y))
      .attr('r', t.r || 2.5);
    dots
      .style('fill', t.hollow ? 'var(--panel)' : color)
      .style('stroke', t.hollow ? color : 'none')
      .style('stroke-width', 1.5);
  });
  (o.series || []).forEach((t) => {
    const path = d3
      .line()
      .defined(isChartPoint)
      .x((p) => x(p.x))
      .y((p) => y(p.y));
    const line = g
      .append('path')
      .datum(t.pts)
      .attr('class', 'hd-line')
      .style('stroke', t.color || COLORS[0]);
    line
      .style('stroke-width', t.width || 2)
      .style('stroke-dasharray', t.dashed ? '4 3' : null)
      .attr('d', path);
  });

  const cross = g.append('line').attr('class', 'hd-cross').attr('y1', top).attr('y2', bottom).style('opacity', 0);
  const datesWithValues = timeline(tracks);
  const nearest = d3.bisector((d) => d.time).center;
  const plain = (v) => num(v, 1);
  const bandAt = new Map(band.map((p) => [+p.x, p]));
  // Two equal endpoints represent a constant reference band, never a scan.
  const uniform = band.length === 2 && band[0].lo === band[1].lo && band[0].hi === band[1].hi;
  tip.attr('aria-hidden', 'true');
  chartCursor(svg, {
    last: datesWithValues.length - 1,
    pick(px) {
      const time = +x.invert(px);
      const i = nearest(datesWithValues, time);
      return Math.abs(datesWithValues[i].time - time) <= (o.snap ?? 10) * DAY ? i : null;
    },
    describe(i) {
      const { time, values } = datesWithValues[i];
      const week = values.find(({ point }) => point.wk)?.point.wk;
      const title = week ? `Week of ${longDate(week)}` : longDate(new Date(time));
      const lines = values.map(({ track, point }) => `${track.name}: ${(track.fmt || o.tipFmt || plain)(point.y)}`);
      const constant = uniform && time >= +band[0].x && time <= +band[1].x;
      const range = bandAt.get(time) || (constant && band[0]);
      if (range) {
        const format = o.band.fmt || plain;
        lines.push(`${o.band.name || 'Band'}: ${format(range.lo)} to ${format(range.hi)}`);
      }
      const row = values.find(({ point }) => point.r)?.point.r;
      if (o.tipRow && row) lines.push(...o.tipRow(row));
      return [title, ...lines];
    },
    show(i, lines, py = top + 12) {
      const px = x(datesWithValues[i].time);
      cross.attr('x1', px).attr('x2', px).style('opacity', 1);
      showTip(tip, el, px, py, lines);
    },
    hide: () => hide(tip, cross),
  });
}

// ---------- bars, one per period ----------

//   data   [{ y, xl: its label, muted, tip: the tooltip's heading, lines: its other lines }]
//   refs, band: { lo, hi }, color, height, aria, name, empty, yFmt
export function barChart(el, o) {
  const { svg, tip, W, H } = chartFrame(el, o.height);
  const { data } = o;
  if (!data.length) {
    emptyNote(el, o.empty || 'No data.');
    return;
  }
  const highest = d3.max([...data.map((d) => d.y || 0), ...(o.refs || []).map((r) => r.y), o.band ? o.band.hi : 0]);
  const y = d3
    .scaleLinear()
    .domain([0, highest || 1])
    .nice(4);
  const yFormat = o.yFmt || d3.format('~s');
  const [left, right, top, bottom] = [axisWidth(svg, y.ticks(4), yFormat), W - 10, 8, H - 22];
  const x = d3.scaleBand().domain(data.keys()).range([left, right]).paddingInner(0.25).paddingOuter(0.1);
  y.range([bottom, top]);
  const width = x.bandwidth();

  svg.attr('aria-label', o.aria || '');
  const g = svg.append('g');
  horizontalGrid(g, y.ticks(4), y, left, right, yFormat);
  if (o.band) {
    const shade = g
      .append('rect')
      .attr('class', 'hd-band')
      .style('fill', 'var(--ok)')
      .attr('x', left)
      .attr('width', right - left);
    shade.attr('y', y(o.band.hi)).attr('height', Math.max(0, y(o.band.lo) - y(o.band.hi)));
  }
  g.append('g')
    .selectAll('path')
    .data(data)
    .join('path')
    .style('fill', (d) => (d.muted ? GRAY : o.color || COLORS[0]))
    .attr('d', (d, i) => barPath(x(i), y(0), width, Math.max(0, y(0) - y(d.y || 0))));
  referenceLines(g, o.refs, y, left, right);

  labelBars(g, data, x, H - 6);

  tip.attr('aria-hidden', 'true');
  chartCursor(svg, {
    last: data.length - 1,
    pick(px) {
      const index = Math.round((px - x(0) - width / 2) / x.step());
      return index < 0 || index >= data.length ? null : index;
    },
    describe(i) {
      const d = data[i];
      return [d.tip || d.xl, ...(d.lines || [`${o.name || 'Value'}: ${yFormat(d.y)}`])];
    },
    show: (i, lines, py = top + 12) => showTip(tip, el, x(i) + width / 2, py, lines),
    hide: () => hide(tip),
  });
}

// Labels under the bars, as many as fit, counting back from the newest
export function labelBars(g, data, x, y) {
  const [left, right] = x.range();
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor((right - left) / 56))));
  const labeled = d3.range(data.length).filter((i) => (data.length - 1 - i) % every === 0);
  const labels = g.append('g').attr('class', 'hd-axis').selectAll('text').data(labeled).join('text');
  labels
    .attr('x', (i) => x(i) + x.bandwidth() / 2)
    .attr('y', y)
    .attr('text-anchor', 'middle')
    .text((i) => data[i].xl);
}

// The outline of a bar, its top corners rounded unless `round` is false
export function barPath(x0, base, width, height, round = true) {
  if (height <= 0) return '';
  const r = round ? Math.min(4, width / 2, height) : 0;
  const [x1, topEdge] = [x0 + width, base - height];
  return `M${x0},${base}V${topEdge + r}Q${x0},${topEdge} ${x0 + r},${topEdge}H${x1 - r}Q${x1},${topEdge} ${x1},${topEdge + r}V${base}Z`;
}

// ---------- a small trend for a table cell ----------

export function sparkline(el, points) {
  el.replaceChildren();
  const pts = drawn(points);
  if (pts.length < 2) {
    el.textContent = pts.length ? 'one draw' : '—';
    return;
  }
  const [W, H] = [84, 22];
  const x = d3
    .scaleUtc()
    .domain(d3.extent(pts, (p) => p.x))
    .range([3, W - 3]);
  const y = d3
    .scaleLinear()
    .domain(d3.extent(pts, (p) => p.y))
    .range([H - 3, 3]);
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
  svg.attr('role', 'img').attr('aria-label', `Trend across ${pts.length} draws`);
  const path = d3
    .line()
    .x((p) => x(p.x))
    .y((p) => y(p.y));
  svg
    .append('path')
    .datum(pts)
    .attr('class', 'hd-line')
    .style('stroke', COLORS[0])
    .style('stroke-width', 1.5)
    .attr('d', path);
  const last = pts.at(-1);
  svg.append('circle').attr('cx', x(last.x)).attr('cy', y(last.y)).attr('r', 2.5).style('fill', COLORS[0]);
}

// ---------- daily measures ----------

export const pointsOf = (rows, field, dateField = 'date') =>
  rows.map((r) => ({ x: parseDate(r[dateField]), y: blank(r[field]) ? null : +r[field], r })).filter((p) => p.x);

// Mean of the last n days, where at least `least` of them have a value
export function rollingMean(points, n, least = Math.ceil(n / 2)) {
  return points.map((p, i) => {
    const from = p.x - (n - 1) * DAY;
    const window = drawn(points.slice(Math.max(0, i - n), i + 1)).filter((q) => q.x >= from);
    return { x: p.x, wk: p.wk, y: window.length >= least ? d3.mean(window, (q) => q.y) : null };
  });
}

// One point per week, Monday to Sunday: the mean of the days that have a value
export function weeklyMeans(points) {
  const monday = (p) => +p.x - ((p.x.getUTCDay() + 6) % 7) * DAY;
  return [...d3.group(drawn(points), monday)]
    .sort((a, b) => a[0] - b[0])
    .map(([start, days]) => ({
      x: new Date(start + 3 * DAY),
      y: d3.mean(days, (p) => p.y),
      n: days.length,
      wk: new Date(start),
    }));
}

// A daily measure: dots, a rolling mean, reference lines and the band of normal noise.
//   range      the tab whose range picker sets how far back it goes ('rng-' + range)
//   roll, minN days in the mean, and how many must have a value
//   need, filter, from, extraSeries(points, since, end), bandFrom: the gate that gives the band
//   and refs, band, height, color, aria, dotName, dotR, snap, d (decimals), tipFmt, yFmt, yTicks
export function dailyChart(el, dataset, field, o) {
  if (missing(el, [dataset, ...(o.need || [])], true)) return;
  const rows = getRows(dataset).filter(o.filter || (() => true));
  const all = drawn(pointsOf(rows, field))
    .filter((p) => !o.from || p.x >= o.from)
    .sort((a, b) => a.x - b.x);
  const days = o.range ? +dash.picked(`rng-${o.range}`) : 0;
  if (!all.length) {
    emptyNote(el, 'No data.');
    return;
  }
  const end = all.at(-1).x;
  const since = days ? new Date(+end - (days - 1) * DAY) : null;
  const pts = all.filter((p) => !since || p.x >= since);

  // past about 13 months nightly dots turn into a smear: draw weekly means and an 8-week mean instead
  const long = end - (since || pts[0].x) > 400 * DAY;
  const dots = long ? weeklyMeans(pts) : pts;
  const window = o.roll || 7;
  const mean = long ? rollingMean(dots, 56, 4) : rollingMean(pts, window, o.minN);
  lineChart(el, {
    refs: o.refs,
    yFmt: o.yFmt,
    yTicks: o.yTicks,
    height: o.height || 190,
    aria: o.aria + (long ? ' (weekly means)' : ''),
    snap: long ? 4 : o.snap || 3,
    xDomain: since && [since, end],
    points: [{ name: long ? 'Weekly mean' : o.dotName || 'Daily', r: long ? 2.2 : o.dotR || 1.8, pts: dots }],
    series: [
      { name: long ? '8-week mean' : `${window}-day mean`, color: o.color, pts: mean },
      ...(o.extraSeries ? o.extraSeries(pts, since, end) : []),
    ],
    band: noiseBand(o, since || pts[0].x, end) || o.band,
    tipFmt: o.tipFmt || ((v) => num(v, o.d ?? 1)),
  });
}

// the 90 days before the last 28, plus and minus what is just noise
function noiseBand(o, start, end) {
  const gate = o.bandFrom && gateRow(o.bandFrom);
  if (!Number.isFinite(gate?.prior90_mean) || !Number.isFinite(gate?.gate)) return null;
  const range = { lo: gate.prior90_mean - gate.gate, hi: gate.prior90_mean + gate.gate };
  const from = new Date(Math.max(+start, +end - 117 * DAY));
  return {
    name: 'Baseline ± gate',
    fmt: o.tipFmt,
    pts: [
      { x: from, ...range },
      { x: end, ...range },
    ],
  };
}
