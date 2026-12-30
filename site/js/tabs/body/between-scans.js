// Body: body fat between scans, from intake, burn and morning weights.
import { GRAY, REFERENCE, chartFrame, hide, horizontalGrid, referenceLines, showTip } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { assess, getRows, missing } from '../../lib/data.js';
import { addCell, addCellOf, emptyNote, encodeValue, make, mark, small, span, tile } from '../../lib/dom.js';
import { DAY, isNumber, longDate, num, parseDate, shortDate, shortDateYear, signed } from '../../lib/format.js';
import { fill, words } from '../../lib/text.js';

const balance = (id) => getRows('bf_balance').find((r) => r.id === id) || {};
const balanceOf = (kind) => getRows('bf_balance').filter((r) => r.kind === kind);

const kcal = (v) => (isNumber(v) ? num(+v, 0) : '—');
const kcalSigned = (v) => (isNumber(v) ? signed(+v, 0) : '—');

// ---------- the headline numbers ----------

dash.draw('bf_tiles', (el) => {
  if (missing(el, ['bf_balance'], true)) return;
  if (assess('l_bf').disputed)
    return emptyNote(
      el,
      'Forecast withheld because the reported starting value is disputed. The chart shows the supplied normalized model for illustration.',
    );
  const nw = balance('now');
  const pj = balance('proj');
  const yr = balance('sp_year');
  const md = balance('model');
  const ceil = +words('body.fat-ceiling');
  el.replaceChildren(
    tile(
      'Body fat now, estimated',
      mark('bf_balance', 'est_rep', 'id=now', num(nw.est_rep, 1)),
      '%',
      span(
        'where a scan today would most likely read; 95% of scans within ',
        mark('bf_balance', 'est_lo', 'id=now', num(nw.est_lo, 1)),
        ' to ',
        mark('bf_balance', 'est_hi', 'id=now', num(nw.est_hi, 1)),
        ' (BodySpec scale). ',
        num(nw.start_rep, 1),
        '% at the ',
        shortDate(nw.start),
        ' scan; since then ',
        num(nw.n_wt, 0),
        ' morning weights and ',
        num(nw.n_both, 0),
        ' logged days',
      ),
      +nw.est_rep >= ceil ? 'bad' : +nw.est_hi >= ceil ? 'warn' : 'ok',
    ),
    tile(
      'Gap at a stable body',
      mark('bf_balance', 'gap', 'id=sp_year', kcalSigned(yr.gap)),
      'kcal a day',
      span(
        'logged intake minus Oura burn, beyond what your scans stored, over the latest year (95% ',
        kcalSigned(yr.gap_lo),
        ' to ',
        kcalSigned(yr.gap_hi),
        '); with the Watch ',
        kcalSigned(yr.gap_a),
      ),
      'info',
    ),
    tile(
      'Fat-neutral logged intake now',
      mark('bf_balance', 'neutral_kin', 'id=proj', kcal(pj.neutral_kin)),
      'kcal a day',
      span(
        'Oura burn over your latest 28 logged days (',
        kcal(pj.oura),
        ') plus the gap (',
        kcal(pj.gap),
        '); you logged ',
        kcal(pj.kin),
      ),
      +pj.kin > +pj.neutral_kin + 150 ? 'warn' : 'ok',
    ),
    tile(
      `At the latest 28 days' pace`,
      mark('bf_balance', 'est_rep', 'id=proj', num(pj.est_rep, 1)),
      '%',
      span(
        'by ',
        shortDate(pj.end),
        ' (95% of scans within ±',
        num(pj.band_pp, 1),
        '); ',
        pj.hit_ceiling ? span(`${ceil}% around `, shortDate(pj.hit_ceiling)) : `no ${ceil}% crossing`,
        '; ',
        kcalSigned(pj.bal_used),
        ' kcal a day after the gap',
      ),
      +pj.est_rep >= ceil ? 'warn' : 'ok',
    ),
    tile(
      'Track record at your scans',
      mark('bf_balance', 'mae', 'id=model', num(md.mae, 2)),
      'pp',
      span(
        'mean miss at ',
        num(md.n_eval, 0),
        ' scans, against ',
        mark('bf_balance', 'mae_earlier', 'id=model', num(md.mae_earlier, 2)),
        ' for the earlier method and ',
        mark('bf_balance', 'mae_naive', 'id=model', num(md.mae_naive, 2)),
        ' for no change; the scans’ own error alone would give ',
        mark('bf_balance', 'floor_mae', 'id=model', num(md.floor_mae, 2)),
      ),
      isNumber(md.mae) && +md.mae < +md.mae_naive ? 'ok' : 'warn',
    ),
  );
});

// ---------- body fat at each scan, the estimate after it, and the projection ----------

dash.draw('ch_bf', (el) => {
  if (missing(el, ['bf_balance', 'assessments'])) return;
  const lines = bodyFatLines();
  if (lines.scans.length) drawBodyFat(el, lines);
  else emptyNote(el, 'No scans yet.');
});

const point = (r, field) => ({ x: parseDate(r.date), y: +r[field], r });
const between = (points, from, to) => points.filter((p) => p.x > from && p.x < to);

// Everything the chart shows, on the normalized scale
function bodyFatLines() {
  const [now, projection, model, reported] = [balance('now'), balance('proj'), balance('model'), assess('l_bf')];
  const from = parseDate(words('body.scans-from'));
  const [today, end] = [parseDate(now.end), parseDate(projection.end || now.end)];
  const weeks = d3.group(balanceOf('bweek'), (r) => r.seg); // the weekly estimates, by the scan they start from
  const weeksAfter = (scanDate, to) =>
    between(
      (weeks.get(scanDate) || []).map((r) => point(r, 'est_bf')),
      parseDate(scanDate),
      to,
    );

  const estimates = balanceOf('bpred')
    .filter((r) => parseDate(r.date) >= from)
    .map((r) => {
      const [start, scan] = [parseDate(r.start), parseDate(r.date)];
      return { r, points: [{ x: start, y: +r.start_bf }, ...weeksAfter(r.start, scan), { x: scan, y: +r.pred_bf }] };
    });

  const known = isNumber(now.est_bf);
  const current = known
    ? [{ x: parseDate(now.start), y: +now.start_avg_bf }, ...weeksAfter(now.start, today), { x: today, y: +now.est_bf }]
    : [];
  const ahead = known
    ? [
        { x: today, y: +now.est_bf },
        ...between(
          balanceOf('pweek').map((r) => point(r, 'est_bf')),
          today,
          end,
        ),
        ...(isNumber(projection.est_bf) ? [{ x: end, y: +projection.est_bf }] : []),
      ]
    : [];

  // the range widens evenly from today's to the next scan's
  const margin = d3.scaleLinear(
    [today, Math.max(end, +today + 1)],
    [now.band_pp || 0, projection.band_pp || now.band_pp || 0],
  );
  const shift =
    isNumber(reported.latest_rep) && isNumber(reported.latest_norm) ? reported.latest_rep - reported.latest_norm : 0;
  return {
    scans: balanceOf('scan')
      .map((r) => point(r, 'meas_bf'))
      .filter((p) => p.x >= from),
    scanError: 1.96 * (isNumber(model.scan_bf_sd) ? +model.scan_bf_sd : 0.6),
    estimates,
    current,
    ahead,
    band: ahead.map((p) => ({ x: p.x, lo: p.y - margin(p.x), hi: p.y + margin(p.x) })),
    ceiling: reported.disputed ? null : +words('body.fat-ceiling') - shift,
    domain: [from, end],
  };
}

function drawBodyFat(el, lines) {
  const { scans, scanError, estimates, current, ahead, band, ceiling, domain } = lines;
  const heights = [
    ...scans.flatMap((p) => [p.y - scanError, p.y + scanError]),
    ...[...estimates.flatMap((e) => e.points), ...current].map((p) => p.y),
    ...band.flatMap((p) => [p.lo, p.hi]),
    ceiling,
  ];
  const { svg, tip, W, H } = chartFrame(el, 280);
  const [left, right, top, bottom] = [38, W - 12, 8, H - 22];
  const x = d3.scaleUtc(domain, [left, right]);
  const y = d3.scaleLinear(d3.extent(heights), [bottom, top]).nice(4);

  svg.attr(
    'aria-label',
    'Body fat, normalized scale: each scan with its own 95% error, the estimate from each scan to the next, the estimate since the latest scan and the projection to the next scan',
  );
  const g = svg.append('g');
  horizontalGrid(g, y.ticks(5), y, left, right, (v) => `${d3.format('.0f')(v)}%`);
  const dates = x.ticks(Math.max(2, Math.min(6, Math.floor((right - left) / 80))));
  const labels = g.append('g').attr('class', 'hd-axis').selectAll('text').data(dates).join('text');
  labels
    .attr('x', x)
    .attr('y', H - 6)
    .attr('text-anchor', 'middle')
    .text(d3.utcFormat('%b %Y'));

  if (band.length) {
    const area = d3
      .area()
      .x((p) => x(p.x))
      .y0((p) => y(p.lo))
      .y1((p) => y(p.hi));
    g.append('path').attr('class', 'hd-band').style('fill', REFERENCE).attr('d', area(band));
  }
  if (ceiling !== null)
    referenceLines(g, [{ y: ceiling, label: `${words('body.fat-ceiling')}% on BodySpec's scale` }], y, left, right);

  const errors = g.append('g').selectAll('line').data(scans).join('line').attr('class', 'hd-ci');
  errors.style('stroke', 'var(--chart-grid)').style('stroke-width', 3);
  errors.attr('x1', (p) => x(p.x)).attr('x2', (p) => x(p.x));
  errors.attr('y1', (p) => y(p.y - scanError)).attr('y2', (p) => y(p.y + scanError));

  const path = d3
    .line()
    .x((p) => x(p.x))
    .y((p) => y(p.y));
  const line = (points, color, width, dashes = null) => {
    const drawn = g.append('path').attr('class', 'hd-line').attr('d', path(points));
    drawn.style('stroke', color).style('stroke-width', width).style('stroke-dasharray', dashes);
  };
  estimates.forEach((e) => line(e.points, GRAY, 1.5));
  if (current.length) line(current, REFERENCE, 2.5);
  if (ahead.length > 1) line(ahead, REFERENCE, 2, '4 3');

  const dots = g.append('g').selectAll('circle').data(scans).join('circle');
  dots
    .attr('cx', (p) => x(p.x))
    .attr('cy', (p) => y(p.y))
    .attr('r', 3.5)
    .style('fill', 'var(--fg)');

  const cross = g.append('line').attr('class', 'hd-cross').attr('y1', top).attr('y2', bottom).style('opacity', 0);
  const hover = svg.append('rect').style('fill', 'transparent');
  hover.attr('x', left).attr('y', top);
  hover.attr('width', right - left).attr('height', bottom - top);
  hover
    .on('pointerleave', () => hide(tip, cross))
    .on('pointermove', (event) => {
      const [px, py] = d3.pointer(event);
      const found = describe(x.invert(px), lines);
      if (!found) {
        hide(tip, cross);
        return;
      }
      cross.attr('x1', x(found.at)).attr('x2', x(found.at)).style('opacity', 1);
      showTip(tip, el, px, py, [longDate(found.at), ...found.text]);
    });
}

const nearest = (points, time, days) => {
  const p = points[d3.bisector((q) => q.x).center(points, time)];
  return p && Math.abs(p.x - time) <= days * DAY ? p : null;
};

// What stands at a moment: a scan, the projection, the estimate since the latest scan or an earlier estimate
function describe(time, { scans, scanError, estimates, current, ahead, band }) {
  const scan = nearest(scans, time, 6);
  if (scan) return { at: scan.x, text: describeScan(scan, scanError, estimates) };

  if (ahead.length && time >= ahead[0].x) {
    const [p, range] = [nearest(ahead, time, 5), nearest(band, time, 5)];
    return (
      p && { at: p.x, text: [`Projection: ${num(p.y, 1)}% (95% of scans ${num(range.lo, 1)} to ${num(range.hi, 1)})`] }
    );
  }
  if (current.length && time >= current[0].x) {
    const now = balance('now');
    const p = nearest(current, time, 5);
    const text = p && [
      `Estimate since the ${shortDate(now.start)} scan: ${num(p.y, 1)}%`,
      `n = ${num(now.n_both, 0)} logged days and ${num(now.n_wt, 0)} morning weights so far`,
    ];
    return p && { at: p.x, text };
  }
  const estimate = estimates.find(({ points }) => time >= points[0].x && time <= points.at(-1).x);
  const p = estimate && nearest(estimate.points, time, 5);
  return p && { at: p.x, text: [`Estimate from the ${shortDate(estimate.r.start)} scan: ${num(p.y, 1)}%`] };
}

function describeScan(scan, scanError, estimates) {
  const text = [`Scan: ${num(scan.y, 1)}% (its own error: ±${num(scanError, 1)}, 95%)`];
  const before = estimates.find((e) => e.r.date === scan.r.date)?.r;
  if (!before) return text;
  const miss = (field) => signed(before[field], 1);
  return [
    ...text,
    `Predicted before it: ${num(before.pred_bf, 1)}%, miss ${miss('err_pp')} pp`,
    `Logs half alone ${miss('energy_err_pp')}, scale half alone ${miss('weight_err_pp')}, earlier method ${miss('earlier_err_pp')}, no change ${miss('naive_err_pp')}`,
    `n = ${num(before.n_log, 0)} logged days and ${num(before.n_wt, 0)} morning weights in the ${num(before.days, 0)} days since the ${shortDate(before.start)} scan`,
  ];
}

// ---------- each scan against the estimate made before it ----------

const maeOf = (rows, f) => {
  const v = rows.map((r) => +r[f]).filter((x) => !isNaN(x));
  return v.length ? d3.mean(v, (x) => Math.abs(x)) : null;
};

dash.draw('t_bf_pred', (el) => {
  if (missing(el, ['bf_balance'], true)) return;
  const md = balance('model');
  const all = balanceOf('bpred');
  const late = all.filter((r) => md.late_from && r.date >= md.late_from);
  const F = ['err_pp', 'energy_err_pp', 'weight_err_pp', 'earlier_err_pp', 'naive_err_pp'];
  const rows = all
    .slice(-10)
    .reverse()
    .map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      const nm = make('div', 'hd-tw');
      nm.append(shortDateYear(r.date), small(`from the ${shortDateYear(r.start)} scan, ${num(r.days, 0)} days`));
      addCell(tr, nm);
      addCellOf(
        tr,
        'hd-r',
        mark('bf_balance', 'pred_bf', w, num(r.pred_bf, 1)),
        ' vs ',
        mark('bf_balance', 'meas_bf', w, num(r.meas_bf, 1)),
      );
      F.forEach((f, k) => {
        const td = addCellOf(
          tr,
          `hd-r${k === 1 || k === 2 ? ' hd-lo' : ''}`,
          mark('bf_balance', f, w, signed(r[f], 1)),
        );
        if (k === 0 && Math.abs(+r.err_pp) < Math.abs(+r.naive_err_pp)) td.classList.add('hd-strong');
      });
      addCell(tr, `${num(r.n_log, 0)}, ${num(r.n_wt, 0)}`, 'hd-r hd-lo');
      return tr;
    });
  const sum = (lab, R) => {
    const tr = make('tr', 'hd-ref-row');
    addCell(tr, lab);
    addCell(tr, '', 'hd-r');
    F.forEach((f, k) => addCell(tr, num(maeOf(R, f), 2), `hd-r${k === 1 || k === 2 ? ' hd-lo' : ''}`));
    addCell(tr, '', 'hd-r hd-lo');
    return tr;
  };
  const out = rows.concat([sum(`Mean miss, all ${all.length} scans`, all)]);
  if (late.length) out.push(sum(`Mean miss, the ${late.length} since ${shortDateYear(md.late_from)}`, late));
  el.replaceChildren(...out);
});

const li = (...k) => {
  const l = make('li');
  l.append(...k);
  return l;
};

dash.draw('bf_why', (el) => {
  if (missing(el, ['bf_balance'], true)) return;
  const md = balance('model');
  const all = balanceOf('bpred');
  const late = all.filter((r) => md.late_from && r.date >= md.late_from);
  const misses = ['err_pp', 'energy_err_pp', 'weight_err_pp', 'earlier_err_pp', 'naive_err_pp']
    .map((f) => maeOf(late, f))
    .filter((v) => v !== null);
  const model =
    (f, d = 2, show = num) =>
    () =>
      mark('bf_balance', f, 'id=model', show(md[f], d));
  const gap = (id) => () => mark('bf_balance', 'gap', `id=${id}`, kcalSigned(balance(id).gap));
  const link = (k) => num(balance(`dr_${k}`).r, 2);
  const values = {
    scanError: model('scan_bf_sd'),
    correlation: model('dexa_rho'),
    twoErrors: num(Math.SQRT2 * +md.scan_bf_sd, 2),
    noiseShare: model('noise_share', 0),
    rmsOld: model('rms_earlier'),
    floor: model('floor_mae'),
    miss: model('mae'),
    missOld: model('mae_earlier'),
    missScale: model('mae_weight'),
    missLogs: model('mae_energy'),
    missNone: model('mae_naive'),
    weights: model('n_weights', 0),
    scans: model('n_eval', 0),
    lateN: late.length,
    lateFrom: shortDateYear(md.late_from),
    lateLow: num(d3.min(misses), 2),
    lateHigh: num(d3.max(misses), 2),
    fullerFit: model('kf_mae_in'),
    fullerMiss: model('kf_mae_late_half'),
    fullerBias: model('kf_bias_late_half', 2, signed),
    drift: model('c_drift', 2, signed),
    gapBefore: gap('sp_before'),
    gapNow: gap('sp_now'),
    gapLatest: gap('sp_latest'),
    gap100: model('gap100_pp'),
    intervals: num(balance('dr_lean').n, 0),
    rLean: link('lean'),
    rDrinks: link('drinks'),
    rLogged: link('logged'),
    rAway: link('away'),
  };
  el.replaceChildren(...words('body.why').map((name) => li(...fill(name, values))));
});

dash.draw('t_bf_span', (el) => {
  if (missing(el, ['bf_balance'], true)) return;
  el.replaceChildren(
    ...balanceOf('span').map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      const nm = make('div', 'hd-tw');
      nm.append(
        r.label,
        small(
          `${shortDateYear(r.start)} to ${shortDateYear(r.end)}, ${num(r.n_iv, 0)} interval${+r.n_iv === 1 ? '' : 's'}`,
        ),
      );
      addCell(tr, nm);
      addCell(tr, num(r.days, 0), 'hd-r hd-lo');
      addCellOf(tr, 'hd-r', mark('bf_balance', 'logged', w, kcalSigned(r.logged)));
      addCellOf(tr, 'hd-r', mark('bf_balance', 'meas', w, kcalSigned(r.meas)));
      addCellOf(
        tr,
        'hd-r',
        mark('bf_balance', 'gap', w, kcalSigned(r.gap)),
        small(`${kcalSigned(r.gap_lo)} to ${kcalSigned(r.gap_hi)}`),
      );
      addCellOf(tr, 'hd-r', mark('bf_balance', 'gap_a', w, kcalSigned(r.gap_a)));
      return tr;
    }),
  );
});

dash.draw('bf_split', (el) => {
  if (missing(el, ['bf_balance'])) return;
  const a = balance('split_b_in');
  const b = balance('split_b_out');
  if (!a.id || !b.id) {
    el.textContent = 'Not enough scan intervals to split the gap yet.';
    return;
  }
  el.replaceChildren(
    'Across ',
    num(a.n_iv, 0),
    ' intervals, each extra logged kcal a day went with ',
    mark('bf_balance', 'coef', 'id=split_b_in', num(a.coef, 2)),
    ` kcal stored (95% ${num(a.lo, 2)} to ${num(a.hi, 2)}) and each extra Oura kcal burned with `,
    mark('bf_balance', 'coef', 'id=split_b_out', num(b.coef, 2)),
    ` (95% ${num(b.lo, 2)} to ${num(b.hi, 2)}). Both ranges hold the 1 and -1 that accurate counts would give, so the scans can't yet say which side is off.`,
  );
});

dash.draw('t_bf_dev', (el) => {
  if (missing(el, ['bf_balance'], true)) return;
  el.replaceChildren(
    ...balanceOf('device').map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, r.label);
      addCellOf(tr, 'hd-r', mark('bf_balance', 'kin', w, kcal(r.kin)));
      addCellOf(tr, 'hd-r', mark('bf_balance', 'oura', w, kcal(r.oura)), small(`${num(r.n_oura, 0)} days`));
      addCellOf(tr, 'hd-r', mark('bf_balance', 'apple', w, kcal(r.apple)), small(`${num(r.n_apple, 0)} days`));
      addCellOf(tr, 'hd-r hd-lo', mark('bf_balance', 'oura_rest', w, kcal(r.oura_rest)));
      addCellOf(tr, 'hd-r hd-lo', mark('bf_balance', 'apple_basal', w, kcal(r.apple_basal)));
      addCellOf(tr, 'hd-r hd-lo', mark('bf_balance', 'cunningham', w, kcal(r.cunningham)));
      return tr;
    }),
  );
});

dash.draw('t_bf_iv', (el) => {
  if (missing(el, ['bf_balance'], true)) return;
  const rows = balanceOf('interval')
    .filter((r) => isNumber(r.err_pp))
    .slice(-10)
    .reverse();
  el.replaceChildren(
    ...rows.map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, `${shortDateYear(r.start)} to ${shortDateYear(r.end)}`);
      addCell(tr, num(r.days, 0), 'hd-r hd-lo');
      addCell(tr, `${num(r.coverage, 0)}%`, 'hd-r hd-lo');
      addCell(tr, kcal(r.kin), 'hd-r');
      addCell(tr, kcal(r.oura), 'hd-r');
      addCell(tr, kcal(r.apple), 'hd-r hd-lo');
      addCellOf(
        tr,
        'hd-r',
        mark('bf_balance', 'meas', w, kcalSigned(r.meas)),
        small(`fat ${signed(r.d_fat, 1)}, lean ${signed(r.d_lean, 1)} lb`),
      );
      addCellOf(tr, 'hd-r', mark('bf_balance', 'gap', w, kcalSigned(r.gap)), small(`±${kcal(1.96 * +r.se_gap)}`));
      addCellOf(
        tr,
        'hd-r',
        mark('bf_balance', 'pred_bf', w, num(r.pred_bf, 1)),
        ' vs ',
        mark('bf_balance', 'meas_bf', w, num(r.meas_bf, 1)),
      );
      const td = addCellOf(
        tr,
        'hd-r',
        mark('bf_balance', 'err_pp', w, signed(r.err_pp, 1)),
        small(`no change: ${signed(r.naive_err_pp, 1)}`),
      );
      if (Math.abs(+r.err_pp) < Math.abs(+r.naive_err_pp)) td.classList.add('hd-strong');
      return tr;
    }),
  );
});

dash.draw('bf_notes', (el) => {
  if (missing(el, ['bf_balance'], true)) return;
  const now = balance('now');
  const dev = balanceOf('device').slice(-1)[0] || {};
  const gap = (id) => () => mark('bf_balance', 'gap', `id=${id}`, kcalSigned(balance(id).gap));
  const values = {
    fatShare: num(now.fat_share, 0),
    fatNoise: num(now.lsc_fat, 1),
    leanNoise: num(now.lsc_lean, 1),
    gapBefore: gap('sp_before'),
    gapNow: gap('sp_now'),
    gapLatest: gap('sp_latest'),
    year: dev.label || 'the latest year',
    ouraRest: kcalSigned(+dev.oura_rest - +dev.cunningham),
    watchRest: kcalSigned(+dev.apple_basal - +dev.cunningham),
    apart: kcal(+dev.oura - +dev.apple),
    ouraEnds: shortDate(now.oura_through),
    ouraFill: kcal(now.oura_fill),
    filledDays: num(now.burn_filled, 0),
  };
  el.replaceChildren(...words('body.balance-notes').map((name) => li(...fill(name, values))));
});
