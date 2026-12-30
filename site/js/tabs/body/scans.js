// Body: DEXA scans, their noise and the scan-day checklist.
import { GRAY, REFERENCE, chartFrame, hide, lineChart, pointsOf, showTip, widestLabel } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { assess, getRows, missing } from '../../lib/data.js';
import { chip, encodeValue, make, mark } from '../../lib/dom.js';
import { isNumber, longDate, num, parseDate, signed } from '../../lib/format.js';

// ---------- Body composition ----------

dash.draw('bd_bf', (el) => {
  if (missing(el, ['dexa_lsc', 'assessments'])) return;
  const r = getRows('dexa_lsc').find((x) => x.metric === 'total_body_fat_pct') || {};
  if (r.disputed)
    return el.replaceChildren(
      make('div', 'hd-tile-l', 'Body fat, normalized'),
      make('div', 'hd-tile-v', num(r.normalized, 1) + '%'),
      chip('Reported change withheld', 'neutral'),
    );
  const bf = assess('l_bf');
  const w = 'metric=total_body_fat_pct';
  const v = make('div', 'hd-tile-v');
  v.append(mark('dexa_lsc', 'reported', w, num(r.reported, 1)), make('span', 'hd-u', '%'));
  const d = make('div', 'hd-tile-d');
  d.append(
    'Change ',
    mark('dexa_lsc', 'delta_reported', w, signed(r.delta_reported, 1)),
    ' vs LSC ±',
    mark('dexa_lsc', 'lsc_reported', w, num(r.lsc_reported, 1)),
    '; normalized ',
    mark('dexa_lsc', 'normalized', w, num(r.normalized, 1)),
    '%; about ',
    mark('assessments', 'est_now', 'id=l_bf', num(bf.est_now, 1)),
    '% now (',
    mark('assessments', 'est_lo', 'id=l_bf', num(bf.est_lo, 1)),
    ' to ',
    mark('assessments', 'est_now_hi', 'id=l_bf', num(bf.est_now_hi, 1)),
    ')',
  );
  const beats = isNumber(r.delta_reported) && isNumber(r.lsc_reported) && Math.abs(+r.delta_reported) > +r.lsc_reported;
  const s = make('div');
  s.append(chip(beats ? 'Beats LSC' : 'No meaningful change', beats ? 'warn' : 'neutral'));
  el.replaceChildren(make('div', 'hd-tile-l', 'Body fat, BodySpec reported'), v, d, s);
});

const scanRow = (m) => getRows('dexa_lsc').find((r) => r.metric === m);

dash.draw('dxs', (el) => {
  if (missing(el, ['dexa_lsc'])) return;
  const r = scanRow(el.dataset.m);
  if (r?.disputed) return el.replaceChildren(chip('Verdict withheld', 'neutral'));
  el.replaceChildren(
    r ? chip(r.beats_lsc ? 'Beats LSC' : 'No meaningful change', r.beats_lsc ? 'warn' : 'neutral') : '—',
  );
});

// ---------- the latest change against the scan's own noise (its LSC) ----------

const LSC_METRICS = [
  'total_body_fat_pct',
  'fat_tissue_lbs',
  'lean_tissue_lbs',
  'total_mass_lbs',
  'trunk_lean_lbs',
  'legs_lean_lbs',
  'arms_lean_lbs',
];

// Two dots per measure, as reported and normalized, both in multiples of the noise
dash.draw('ch_dx_lsc', (el) => {
  if (missing(el, ['dexa_lsc'], true)) return;
  const rows = LSC_METRICS.map(scanRow)
    .filter(Boolean)
    .map((r) => ({
      ...r,
      reportedAt: r.delta_reported / r.lsc_reported,
      normalizedAt: r.delta_normalized / r.lsc_gate,
    }));
  const [height, top] = [28, 6];
  const bottom = top + height * rows.length;
  const { svg, tip, W } = chartFrame(el, bottom + 24);
  const labels = rows.map((r) => r.label);
  const [left, right] = [Math.ceil(widestLabel(svg, labels)) + 12, W - 12];
  const furthest = d3.max(rows, (r) => Math.max(Math.abs(r.reportedAt), Math.abs(r.normalizedAt))) || 1;
  const limit = Math.max(1.5, Math.ceil(furthest * 2) / 2);
  const x = d3.scaleLinear([-limit, limit], [left, right]);

  svg.attr(
    'aria-label',
    'Latest scan change divided by its LSC for each metric, normalized and undisputed reported values only; the shaded band is within the LSC.',
  );
  const noise = svg.append('rect').attr('class', 'hd-band').style('fill', 'var(--ok)');
  noise.attr('x', x(-1)).attr('width', x(1) - x(-1));
  noise.attr('y', top).attr('height', bottom - top);
  svg.append('line').attr('class', 'hd-ref').attr('x1', x(0)).attr('x2', x(0)).attr('y1', top).attr('y2', bottom);
  const axis = svg.append('g').attr('class', 'hd-axis').selectAll('text').data(x.ticks(5)).join('text');
  axis
    .attr('x', x)
    .attr('y', bottom + 16)
    .attr('text-anchor', 'middle')
    .text((v) => (v ? d3.format('+.1~f')(v) : '0') + (v === limit ? ' × LSC' : ''));

  rows.forEach((r, i) => {
    const y = top + height * (i + 0.5);
    const label = svg.append('g').attr('class', 'hd-axis').append('text').text(r.label);
    label.attr('x', left - 8).attr('y', y + 4);
    label.attr('text-anchor', 'end');
    if (!r.disputed) {
      const link = svg.append('line').style('stroke', 'var(--chart-grid)').style('stroke-width', 2);
      link.attr('x1', x(r.reportedAt)).attr('x2', x(r.normalizedAt)).attr('y1', y).attr('y2', y);
      drawDot(svg, x(r.reportedAt), y, GRAY);
    }
    drawDot(svg, x(r.normalizedAt), y, REFERENCE);
    const hover = svg.append('rect').style('fill', 'transparent');
    hover.attr('x', left).attr('y', y - height / 2);
    hover.attr('width', right - left).attr('height', height);
    hover
      .on('pointerleave', () => hide(tip))
      .on('pointermove', (event) =>
        showTip(tip, el, ...d3.pointer(event, el), [
          r.label,
          r.disputed
            ? 'Reported change withheld'
            : `As reported: ${signed(r.delta_reported, 1)} ${r.unit} (LSC ${num(r.lsc_reported, 1)})`,
          `Normalized: ${signed(r.delta_normalized, 1)} ${r.unit} (LSC ${num(r.lsc_gate, 1)})`,
        ]),
      );
  });
});

function drawDot(svg, x, y, color) {
  const dot = svg.append('circle').attr('cx', x).attr('cy', y).attr('r', 5);
  dot.style('fill', color).style('stroke', 'var(--panel)').style('stroke-width', 2);
}

// ---------- the trend across scans ----------

dash.draw('ch_dx_trend', (el) => {
  if (missing(el, ['dexa_trend'], true)) return;
  const metric = dash.picked('dx-metric');
  const rows = getRows('dexa_trend').filter((r) => r.metric === metric);
  lineChart(el, {
    height: 230,
    aria: `DEXA ${metric} trend with 95% band, normalized and reported points`,
    band: {
      name: '95% band',
      color: REFERENCE,
      pts: rows.map((r) => ({ x: parseDate(r.date), lo: r.lo95, hi: r.hi95 })),
    },
    series: [{ name: 'Trend', color: REFERENCE, pts: pointsOf(rows, 'trend') }],
    points: [
      {
        name: 'As reported',
        color: GRAY,
        hollow: true,
        r: 3,
        pts: pointsOf(
          rows.filter((r) => !r.disputed),
          'reported',
        ),
      },
      { name: 'Normalized', color: REFERENCE, r: 3.5, pts: pointsOf(rows, 'normalized') },
    ],
    tipFmt: (v) => `${num(v, 1)} ${rows[0].unit}`,
    snap: 45,
    yFmt: d3.format('~f'),
  });
});

// ---------- the next scan ----------

dash.draw('dexa_check', (el) => {
  if (missing(el, ['dexa_checklist'], true)) return;
  const rows = d3.sort(getRows('dexa_checklist'), (r) => +r.order);
  if (!rows.length) {
    const li = make('li', '', 'No checklist items saved yet.');
    el.replaceChildren(li);
    return;
  }
  el.replaceChildren(
    ...rows.map((r) => {
      const li = make('li');
      const box = make('input');
      box.type = 'checkbox';
      box.disabled = true;
      box.checked = r.done;
      box.id = `ck-${r.id}`;
      const label = make('label');
      label.htmlFor = box.id;
      label.textContent = r.item;
      li.append(box, label);
      return li;
    }),
  );
});

// ---------- Notes on these numbers ----------

// How much Apple's burn reads low (or intake high), in kcal a day: over the half-years that have both, the median
// of intake minus Apple's burn, less the net energy the weight trend implies
dash.draw('gap', (el) => {
  if (missing(el, ['lean_blocks'])) return;
  const both = getRows('lean_blocks').filter((r) => isNumber(r.net_apple) && isNumber(r.net_scale));
  el.textContent = num(
    d3.median(both, (r) => r.net_apple - r.net_scale),
    0,
  );
});

dash.draw('ra_alt', (el) => {
  if (missing(el, ['region_attribution'], true)) return;
  const alt = getRows('region_attribution').filter((r) => !r.primary);
  if (!alt.length) {
    el.replaceChildren();
    return;
  }
  const parts = ['Also tested: '];
  alt.forEach((r, i) => {
    const w = `id=${encodeValue(r.id)}`;
    parts.push(
      `${(i ? '; ' : '') + String(r.driver_label).toLowerCase()}, `,
      mark('region_attribution', 'slope', w, signed(r.slope, 2)),
      ' lb a month per +5 sets a week (95% ',
      mark('region_attribution', 'lo', w, signed(r.lo, 2)),
      ' to ',
      mark('region_attribution', 'hi', w, signed(r.hi, 2)),
      `, ${r.verdict})`,
    );
  });
  parts.push('.');
  el.replaceChildren(...parts);
});

dash.draw('bp', (el) => {
  if (missing(el, ['bp_readings'])) return;
  const rows = getRows('bp_readings');
  el.textContent = rows.length
    ? `Blood pressure: ${rows.length} readings; last ${rows.at(-1).systolic}/${rows.at(-1).diastolic} on ${longDate(rows.at(-1).date)}.`
    : 'No blood pressure readings in this profile.';
});

// Display both source records. Choosing an internal storage convention does
// not determine which reading is correct.
dash.draw('scan_conflicts', (el) => {
  const scans = getRows('dexa_scans');
  const rows = getRows('dexa_lsc').filter((r) => r.disputed);
  el.closest('#scan-conflicts').hidden = !rows.length;
  el.replaceChildren(
    ...rows.map((r) => {
      const tr = make('tr');
      const scan = scans.find((s) => s.scan_id === r.scan_id);
      const trend = getRows('dexa_trend').find((t) => t.scan_id === r.scan_id && t.metric === r.metric);
      const source = mark('dexa_scans', 'scan_id', 'scan_id=' + r.scan_id, longDate(r.date));
      const values = [
        source,
        r.label,
        r.unit,
        r.reported,
        scan.replaced_trend_readings[r.metric],
        r.normalized,
        trend.trend,
      ];
      for (const v of values) {
        const td = make('td');
        td.append(v);
        tr.append(td);
      }
      return tr;
    }),
  );
});
