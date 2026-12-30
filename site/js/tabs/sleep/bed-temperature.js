// Sleep: bedroom and bed temperature.
import { COLORS, lineChart } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { addCell, encodeValue, make, mark } from '../../lib/dom.js';
import { effectRow } from '../../lib/effects.js';
import { forestPlot } from '../../lib/forest.js';
import { DAY, hoursMinutes, isNumber, num, parseDate } from '../../lib/format.js';
import { words } from '../../lib/text.js';

const matchedNights = () => getRows('eightsleep_nights').filter((r) => r.matched);

dash.draw('es_tiles', (el) => {
  if (missing(el, ['eightsleep_nights'], true)) return;
  const all = getRows('eightsleep_nights');
  const M = matchedNights();
  const end = d3.max(M, (r) => parseDate(r.date));
  const lo = new Date(+end - 89 * DAY);
  const R = M.filter((r) => parseDate(r.date) >= lo);
  const med = (f) =>
    d3.median(
      R.map((r) => r[f])
        .filter(isNumber)
        .map(Number),
    );
  const hr = all.filter((r) => /heart rate/.test(r.reason)).length;
  const other = all.length - M.length - hr;
  const T = [
    ['Bedroom, median', num(med('room_f'), 1), '°F', `last 90 days, ${R.length} matched nights`],
    ['Bed surface, median', num(med('bed_f'), 1), '°F', 'what the cover reads under you'],
    ['Matched nights', num(M.length, 0), 'nights', `of ${num(all.length, 0)} Eight Sleep sessions`],
    ['Left out', num(all.length - M.length, 0), 'nights', words('sleep.bed.left-out', { hr, other })],
  ];
  el.replaceChildren(
    ...T.map(([l, v, u, d]) => {
      const t = make('div', 'hd-tile');
      const vv = make('div', 'hd-tile-v', v);
      vv.append(make('span', 'hd-u', u));
      t.append(make('div', 'hd-tile-l', l), vv, make('div', 'hd-tile-d', d));
      return t;
    }),
  );
});

dash.draw('ch_es_month', (el) => {
  if (missing(el, ['eightsleep_nights'])) return;
  const by = d3.group(matchedNights(), (r) => String(r.date).slice(0, 7));
  const pts = (f) =>
    d3.sort(
      [...by.entries()]
        .map(([m, v]) => ({
          x: parseDate(`${m}-15`),
          y: d3.median(
            v
              .map((r) => r[f])
              .filter(isNumber)
              .map(Number),
          ),
          n: v.length,
        }))
        .filter((p) => p.n >= 7 && isNumber(p.y)),
      (r) => +r.x,
    );
  lineChart(el, {
    height: 200,
    aria: 'Monthly median bedroom and bed-surface temperature on matched nights',
    snap: 20,
    yFmt: (v) => `${num(v, 0)}°`,
    series: [
      { name: 'Bed surface', pts: pts('bed_f'), color: COLORS[1], fmt: (v) => `${num(v, 1)} °F` },
      { name: 'Bedroom', pts: pts('room_f'), fmt: (v) => `${num(v, 1)} °F` },
    ],
  });
});

dash.draw('t_es_q', (el) => {
  if (missing(el, ['temp_effects'], true)) return;
  const v = el.dataset.var;
  const Q = d3.sort(
    getRows('temp_effects').filter((r) => r.kind === 'quint' && r.var === v),
    (r) => +r.bin,
  );
  el.replaceChildren(
    ...Q.map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, ['Coolest', '2nd', '3rd', '4th', 'Warmest'][r.bin - 1] || r.bin);
      addCell(tr, `${num(r.t_lo, 1)}-${num(r.t_hi, 1)}`, 'hd-r');
      [
        ['n', 0, 'hd-lo'],
        ['deep_min', 0],
        ['rem_min', 0, 'hd-lo'],
        ['total_min', 'hm'],
        ['hrv_oura_ms', 1],
        ['lowest_hr', 1, 'hd-lo'],
        ['readiness', 1],
      ].forEach(([f, d, cls]) => {
        const td = make('td', `hd-r${cls ? ` ${cls}` : ''}`);
        td.append(mark('temp_effects', f, w, d === 'hm' ? hoursMinutes(r[f]) : num(r[f], d)));
        tr.append(td);
      });
      return tr;
    }),
  );
});

dash.draw('ch_es_fx', (el) => {
  if (missing(el, ['temp_effects'], true)) return;
  const o = dash.picked('es-outcome');
  const rows = getRows('temp_effects')
    .filter((r) => r.kind === 'model' && r.outcome === o)
    .map((r) =>
      effectRow(r, (q) => (q.var === 'room_f' ? 'Each +1 °F of bedroom temperature' : 'Each +1 °F of bed-surface temperature')),
    );
  forestPlot(el, rows, { aria: 'Night-to-night change per +1 °F of room or bed temperature, with 95% intervals' });
});
