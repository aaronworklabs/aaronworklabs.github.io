// Training: weekly sets for each muscle, with partial credit.
import { COLORS, chartFrame, hide, labelBars, showTip, widestLabel } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { awayFor, getRows, missing, oldestFirst } from '../../lib/data.js';
import { addCell, addCellOf, chip, emptyNote, encodeValue, groupRow, make, mark, small, span } from '../../lib/dom.js';
import { isNumber, longDate, num, shortDate, signed } from '../../lib/format.js';
import { words } from '../../lib/text.js';

const muscleSets = () => getRows('muscle_sets');

const MUSCLE_WINDOW = {
  l4w: 'latest 4 weeks',
  p12w: '12 weeks before',
  y1: 'last 12 months',
  phase_now: words('phase.now.since'),
  phase_before: words('phase.before.name'),
};

dash.draw('ms_win_note', (el) => {
  if (missing(el, ['muscle_sets'])) return;
  const wn = dash.picked('ms-win');
  const r = muscleSets().find((x) => x.kind === 'summary') || {};
  el.textContent = `${MUSCLE_WINDOW[wn] || wn}: ${longDate(r[`start_${wn}`])} to ${longDate(r[`end_${wn}`])}`;
});

// weekly sets as a band
const volumeBand = (v) =>
  !isNumber(v)
    ? null
    : +v < 5
      ? ['Low', 'warn']
      : +v < 10
        ? ['Moderate', 'neutral']
        : +v <= 20
          ? ['Growth range', 'ok']
          : ['High', 'info'];

dash.draw('t_ms', (el) => {
  if (missing(el, ['muscle_sets'], true)) return;
  const wn = dash.picked('ms-win');
  const S = d3.sort(
    muscleSets().filter((r) => r.kind === 'summary'),
    (r) => +r.order,
  );
  const row = (r) => {
    const tr = make('tr', r.tier === 'detail' ? 'ms-sub' : '');
    const w = `id=${encodeValue(r.id)}`;
    const nm = make('div');
    nm.append(r.label);
    if (r.tier === 'detail') nm.append(small('part of shoulders'));
    addCell(tr, nm);
    const fr = r[`frac_${wn}`];
    const b = volumeBand(fr);
    addCellOf(tr, 'hd-r', mark('muscle_sets', `frac_${wn}`, w, num(fr, 1)));
    addCellOf(tr, 'hd-r hd-lo', mark('muscle_sets', `direct_${wn}`, w, num(r[`direct_${wn}`], 1)));
    addCellOf(tr, 'hd-r', mark('muscle_sets', `hits_${wn}`, w, num(r[`hits_${wn}`], 1)));
    addCell(tr, b ? chip(b[0], b[1]) : '—');
    addCellOf(tr, 'hd-r hd-lo', wn === 'l4w' ? mark('muscle_sets', 'chg_l4w', w, signed(r.chg_l4w, 1)) : '—');
    const top = wn === 'l4w' ? r.top_l4w : r.top_y1;
    const tdv = make('div', 'hd-tw');
    tdv.append(top && top !== 'none' ? top : 'none');
    if (wn !== 'l4w' && wn !== 'y1' && top && top !== 'none') tdv.append(small('last 12 months'));
    addCell(tr, tdv, 'hd-lo');
    return tr;
  };
  const out = [];
  S.filter((r) => r.tier !== 'minor').forEach((r) => out.push(row(r)));
  out.push(groupRow(7, 'Smaller muscles, mostly worked by other lifts'));
  S.filter((r) => r.tier === 'minor').forEach((r) => out.push(row(r)));
  el.replaceChildren(...out);
});

// ---------- the last 26 weeks: a square for each muscle and week, darker for more sets ----------

const SHADES = [
  { from: 0, label: 'none', opacity: 0 },
  { from: 0.01, label: 'under 5 sets', opacity: 0.22 },
  { from: 5, label: '5 to 9 sets', opacity: 0.45 },
  { from: 10, label: '10 to 20 sets', opacity: 0.75 },
  { from: 20.01, label: 'over 20 sets', opacity: 1 },
];
const shadeOf = (sets) => SHADES.findLast((shade) => sets >= shade.from);

const HEAT_ROWS = ['away', 'chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs'];
const ROW = 20;

dash.draw('ch_ms', (el) => {
  if (missing(el, ['muscle_sets', 'muscle_weeks'])) return;
  const weeks = oldestFirst(getRows('muscle_weeks'), 'week').slice(-26);
  const names = new Map(
    muscleSets()
      .filter((r) => r.kind === 'summary')
      .map((r) => [r.muscle, r.label]),
  );
  const box = make('div');
  el.replaceChildren(shadeLegend(), box);
  if (weeks.length) drawHeatmap(box, weeks, (row) => (row === 'away' ? 'Away' : names.get(row) || row));
  else emptyNote(box, 'No weeks logged.');
});

function shadeLegend() {
  const legend = make('div', 'hd-legend');
  SHADES.forEach(({ label, opacity }) => {
    const swatch = make('i', opacity ? 'zn-sw sw-1' : 'zn-sw ms-sw0');
    if (opacity) swatch.style.opacity = opacity;
    legend.append(span(swatch, label));
  });
  legend.append(span(make('i', 'zn-sw tv-sw'), 'away from home'));
  return legend;
}

function drawHeatmap(box, weeks, nameOf) {
  const [top, height] = [4, HEAT_ROWS.length * ROW];
  const { svg, tip, W, H } = chartFrame(box, top + height + 22);
  const left = Math.ceil(Math.max(8, widestLabel(svg, HEAT_ROWS.map(nameOf)))) + 12;
  const x = d3
    .scaleBand()
    .domain(weeks.keys())
    .range([left, W - 20])
    .paddingInner(0.12);
  const away = awayFor('week');

  svg.attr(
    'aria-label',
    `Fractional working sets per week for ten muscle groups over the last ${weeks.length} weeks, shaded by volume band, with a row for days away from home`,
  );
  const g = svg.append('g');
  const labels = g.append('g').attr('class', 'hd-axis');
  HEAT_ROWS.forEach((row, i) => {
    const y = top + i * ROW;
    const label = labels
      .append('text')
      .attr('x', left - 8)
      .attr('y', y + ROW / 2);
    label.attr('dy', '0.32em').attr('text-anchor', 'end').text(nameOf(row));
    weeks.forEach((week, k) => {
      const square = g.append('rect').attr('x', x(k)).attr('width', x.bandwidth()).attr('rx', 2);
      if (row === 'away') {
        square.attr('y', y + 3).attr('height', ROW - 6);
        shadeAway(square, away[week.week]);
      } else {
        square.attr('y', y + 2).attr('height', ROW - 4);
        shadeSets(square, week[`f_${row}`]);
      }
    });
  });
  labelBars(
    g,
    weeks.map((week) => ({ xl: shortDate(week.week) })),
    x,
    H - 6,
  );

  const hover = g.append('g').selectAll('rect').data(weeks).join('rect');
  hover
    .attr('x', (d, i) => x(i) - 1)
    .attr('width', x.bandwidth() + 2)
    .attr('y', top)
    .attr('height', height)
    .style('fill', 'transparent')
    .on('pointerleave', () => hide(tip))
    .on('pointermove', (event, week) => {
      const [px, py] = d3.pointer(event, box);
      const row = HEAT_ROWS[Math.max(0, Math.min(HEAT_ROWS.length - 1, Math.floor((py - top) / ROW)))];
      const first = row === 'away' ? describeAway(away[week.week]) : describeSets(nameOf(row), week, row);
      const training = `${num(week.sessions, 0)} session${+week.sessions === 1 ? '' : 's'}, ${num(week.sets, 0)} working sets`;
      showTip(tip, box, px, py, [`Week of ${longDate(week.week)}`, first, training]);
    });
}

function shadeSets(square, sets) {
  const { opacity } = shadeOf(+sets || 0);
  if (opacity) square.style('fill', COLORS[0]).style('fill-opacity', opacity);
  else square.attr('class', 'ms-c0');
}

function shadeAway(square, away) {
  if (away?.days > 0) square.attr('class', 'tv-band').style('fill-opacity', 0.08 + 0.3 * away.frac);
  else square.attr('class', 'ms-c0');
}

const describeSets = (name, week, muscle) =>
  `${name}: ${num(week[`f_${muscle}`], 1)} sets with partial credit, ${num(week[`d_${muscle}`], 1)} direct`;

function describeAway(away) {
  if (!(away?.days > 0)) return 'Home all week';
  return `Away ${away.days} day${away.days === 1 ? '' : 's'}${away.text ? `: ${away.text}` : ''}`;
}

// ---------- how each lift counts ----------

dash.draw('t_msmap', (el) => {
  if (missing(el, ['muscle_sets'], true)) return;
  const M = muscleSets()
    .filter((r) => r.kind === 'map')
    .sort((a, b) => (+b.sets_y1 || 0) - (+a.sets_y1 || 0) || (+b.sets || 0) - (+a.sets || 0));
  el.replaceChildren(
    ...M.map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, r.exercise);
      addCell(tr, r.credits);
      addCellOf(tr, 'hd-r', mark('muscle_sets', 'sets_y1', w, num(r.sets_y1, 0)));
      addCellOf(tr, 'hd-r hd-lo', mark('muscle_sets', 'sets', w, num(r.sets, 0)));
      addCell(tr, r.source === 'Boostcamp' ? 'Boostcamp' : r.source === 'override' ? 'Boostcamp, corrected' : 'ours', 'hd-lo');
      addCell(tr, r.note ? make('div', 'hd-tw', r.note) : '—', 'hd-lo');
      return tr;
    }),
  );
});
