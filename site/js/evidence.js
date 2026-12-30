// The same evidence object drives every card, chart, comparison and explanation.
import { make, mark } from './lib/dom.js';
import { num, signed, shortDate, longDate } from './lib/format.js';
import { back, evidenceFor } from './lib/observations.js';
const byId = (id) => document.getElementById(id);
const btn = (text, fn) => {
  const el = make('button', 'method-link', text);
  el.type = 'button';
  el.onclick = fn;
  return el;
};
const link = (text, id) => {
  const el = make('a', 'detail-link', text);
  el.href = '#' + id;
  return el;
};
const statusText = { met: 'Target met', missed: 'Target missed', observed: 'Observed', insufficient: 'Low coverage' };
const rule = (e) =>
  e.op
    ? (e.op === '<' ? '< ' : '≥ ') + num(e.threshold, Number.isInteger(e.threshold) ? 0 : 1) + ' ' + e.unit
    : 'No target set';
const period = (e) => shortDate(e.start) + ' – ' + longDate(e.end);
const mean = (e) => num(e.mean, e.precision);
const diff = (e) =>
  e.delta === null ? 'No comparison' : signed(e.delta, e.precision) + ' ' + e.unit + ' vs prior 90 days';
function gap(e) {
  if (e.stale) return 'Stale source. Refresh the export to assess this target.';
  if (e.status === 'insufficient') return 'Only ' + e.included + ' days available. Target assessment withheld.';
  if (!e.op) return 'Average of the observed days.';
  const d = e.mean - e.threshold;
  if (d === 0)
    return 'Exactly at the line. ' + (e.op === '<' ? 'The target requires less.' : 'Equality meets the target.');
  const amount = num(Math.abs(d), e.precision);
  return (
    (+amount === 0 ? 'Less than ' + num(10 ** -e.precision, e.precision) : amount) +
    ' ' +
    e.unit +
    (d > 0 ? ' above' : ' below') +
    ' the target.'
  );
}

export function dailyChart(e, small = false) {
  const box = make('div', 'daily' + (small ? ' daily-mini' : ''));
  const svg = d3
    .create('svg')
    .attr('viewBox', '0 0 560 128')
    .attr('preserveAspectRatio', 'none')
    .attr('role', 'slider')
    .attr('tabindex', 0)
    .attr('aria-valuemin', 1)
    .attr('aria-valuemax', e.days)
    .attr('aria-label', e.label + ' by day. Use left or right arrow keys to inspect.');
  const step = 560 / e.days;
  const high = Math.max(1, e.threshold ?? 0, ...e.records.filter((r) => !r.reason).map((r) => r.value)) * 1.06;
  const y = (v) => 125 - (120 * v) / high;
  for (const v of [0, high / 2, high])
    svg
      .append('path')
      .attr('d', 'M0 ' + y(v) + 'h560')
      .attr('stroke', 'var(--chart-grid)');
  const bars = svg
    .selectAll('rect')
    .data(e.records)
    .join('rect')
    .attr('x', (_, i) => step * i + 2)
    .attr('width', step - 4)
    .attr('rx', 2)
    .attr('y', (r) => (r.reason ? 121 : y(r.value)))
    .attr('height', (r) => (r.reason ? 4 : Math.max(1, 125 - y(r.value))))
    .attr('fill', (r) =>
      r.reason
        ? 'var(--chart-muted)'
        : !e.op || (e.op === '<' ? r.value < e.threshold : r.value >= e.threshold)
          ? 'var(--sea)'
          : 'var(--ochre)',
    );
  if (e.op)
    svg
      .append('path')
      .attr('d', 'M0 ' + y(e.threshold) + 'h560')
      .attr('stroke', 'var(--fg)')
      .attr('stroke-dasharray', '4 3')
      .attr('vector-effect', 'non-scaling-stroke');
  const labels = make('div', 'daily-labels');
  const readout = make('output');
  labels.append(make('span', '', shortDate(e.start)), readout, make('span', '', shortDate(e.end)));
  let current = e.days - 1;
  function show(i, active = true) {
    current = Math.max(0, Math.min(e.days - 1, i));
    const r = e.records[current];
    const value = r.reason || r.value + ' ' + e.unit;
    readout.textContent = shortDate(r.date) + ' · ' + value;
    svg.attr('aria-valuenow', current + 1).attr('aria-valuetext', longDate(r.date) + ' · ' + value);
    bars.attr('opacity', (_, j) => (!active || j === current ? 1 : 0.54));
  }
  function point(ev) {
    show(Math.floor(d3.pointer(ev, svg.node())[0] / step));
  }
  svg
    .on('pointerdown', point)
    .on('pointermove', point)
    .on('pointerleave', () => show(current, false))
    .on('focus', () => show(current))
    .on('blur', () => show(current, false))
    .on('keydown', (ev) => {
      const to = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: e.days - 1 }[ev.key];
      if (to !== undefined) {
        ev.preventDefault();
        show(to);
      }
    });
  box.append(svg.node(), labels);
  show(current, false);
  return box;
}

function explanation(e, pack) {
  const sum = byId('source-method');
  const missing = e.records.filter((r) => r.reason);
  const formula = e.included
    ? Number(e.total.toFixed(6)) + ' ÷ ' + e.included + ' = ' + num(e.mean, 4) + ' ' + e.unit
    : 'No eligible observations';
  const line = make('p', 'verdict', statusText[e.status] + ' · ' + gap(e));
  const comparison =
    e.delta == null
      ? 'Comparison withheld. At least 20 current days and 63 earlier days are required.'
      : diff(e) + ' (' + num(e.prior, e.precision) + ' ' + e.unit + ').';
  const excluded = missing.length
    ? missing
        .map((r) => {
          const detail = pack.data[e.source].find((row) => row.date === r.date)?.exclude_reason;
          return shortDate(r.date) + ' — ' + r.reason.toLowerCase() + (detail ? ' (' + detail + ')' : '');
        })
        .join(', ') + '.'
    : 'No missing days.';
  sum.replaceChildren(
    line,
    make('p', 'formula', formula),
    make('p', '', period(e) + ' · ' + e.included + ' of ' + e.days + ' days included. ' + excluded),
    make(
      'p',
      '',
      e.source === 'nutrition_daily'
        ? 'Only complete logs count. A missing value contributes neither a day nor a zero.'
        : 'Each day with a measurement counts once. Gaps are excluded.',
    ),
    make(
      'p',
      '',
      comparison +
        ' Earlier window ' +
        shortDate(e.priorStart) +
        ' – ' +
        longDate(e.priorEnd) +
        ' (' +
        e.priorIncluded +
        '/90).',
    ),
    make(
      'p',
      '',
      e.op
        ? 'Rule for the unrounded mean · ' + rule(e) + '. Averages describe the observed dates only.'
        : 'No goal has been assigned. Coverage does not establish a cause.',
    ),
  );
  const details = make('details', 'trace-days');
  details.append(make('summary', '', 'Inspect all ' + e.days + ' days'));
  const table = make('table', 'hd-table');
  const body = make('tbody');
  for (const r of e.records) {
    const tr = make('tr');
    tr.append(make('td', '', r.date), make('td', '', r.reason || String(r.value)));
    body.append(tr);
  }
  table.append(body);
  details.append(table);
  sum.append(details);
  return pack.data[e.source]
    .filter((r) => r.date >= e.priorStart && r.date <= e.end)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function card(e, inspect, compact = false, primary = false) {
  const article = make('article', 'result-card' + (compact ? ' compact' : ''));
  if (primary) article.id = 'review-' + e.id;
  article.dataset.metric = e.id;
  const header = make('div', 'spread');
  const status = make('span', 'result-state ' + e.status, statusText[e.status]);
  header.append(make('h3', '', e.label), status);
  const value = make('div', 'current-reading');
  value.append(mark('evidence', 'mean', 'id=' + e.id, mean(e)), make('small', '', e.unit));
  const caption = make('div', 'spread caption');
  caption.append(make('span', '', diff(e)), make('span', '', e.included + '/' + e.days + ' days'));
  article.append(header, value, make('p', 'target-copy', gap(e)), caption, dailyChart(e, compact));
  const footer = make('div', 'spread rule-row');
  footer.append(
    make('span', '', e.op ? 'Target ' + rule(e) : 'Daily readings'),
    btn(compact ? 'Calculation ↗' : 'How was this calculated?', () => inspect(e)),
  );
  article.append(footer);
  return article;
}

function ledger(parent, rows, inspect) {
  const box = make('div', 'ledger');
  const heading = make('div', 'ledger-row ledger-labels');
  for (const label of ['Measure', 'Latest 28 days', 'Prior 90', 'Change', 'Coverage', 'Target', 'Result'])
    heading.append(make('span', '', label));
  box.append(heading);
  for (const e of rows) {
    const row = make('div', 'ledger-row');
    const title = btn(e.label + ' ↗', () => inspect(e));
    title.setAttribute('aria-label', 'How was ' + e.label + ' calculated?');
    const value = make('span');
    value.append(mark('evidence', 'mean', 'id=' + e.id, mean(e)), ' ' + e.unit);
    row.append(
      title,
      value,
      make('span', 'earlier', num(e.prior, e.precision)),
      make('span', 'change', signed(e.delta, e.precision)),
      make('span', 'days', e.included + '/' + e.days),
      make('span', 'goal', rule(e)),
      make('span', 'result-state ' + e.status, statusText[e.status]),
    );
    box.append(row);
  }
  parent.append(box);
}

// A self-contained counterfactual. Nothing writes to the locked public pack.
function experiment(parent) {
  const section = make('details', 'review-fold experiment');
  section.id = 'experiment';
  const label = make('summary', '', 'Try changing one day of food data');
  const note = make(
    'p',
    '',
    'This separate example starts with 28 days at 24 g. Set the final day to 52 g to test the strict cutoff. The record above stays unchanged.',
  );
  const controls = make('div', 'scenario-controls');
  const slider = make('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '60';
  slider.step = '1';
  slider.value = '24';
  slider.setAttribute('aria-label', 'Final day, grams of saturated fat');
  const out = make('output', 'formula');
  out.setAttribute('aria-live', 'polite');
  function draw() {
    const n = Number(slider.value);
    const rows = Array.from({ length: 28 }, (_, i) => ({
      date: back('2024-02-29', 27 - i),
      logged: true,
      satfat_g: i === 27 ? n : 24,
    }));
    const [e] = evidenceFor({ nutrition_daily: rows }, rows.at(-1).date, { satfat: 25 });
    out.textContent =
      'Day 28 · ' +
      n +
      ' g   /   ' +
      e.total +
      ' ÷ 28 = ' +
      num(e.mean, 3) +
      ' g/day   /   ' +
      statusText[e.status] +
      ' (' +
      rule(e) +
      ')';
    out.dataset.status = e.status;
  }
  slider.oninput = draw;
  controls.append(
    slider,
    btn('Set 52 g', () => {
      slider.value = 52;
      draw();
    }),
    btn('Reset', () => {
      slider.value = 24;
      draw();
    }),
  );
  section.append(label, note, controls, out);
  draw();
  parent.append(section);
}

function profileTabs(pack, inspect) {
  const { profile: p, data } = pack;
  for (const [tab, source] of [
    ['sleep', 'sleep_daily'],
    ['food', 'nutrition_daily'],
  ]) {
    const panel = byId('tab-' + tab);
    if (!panel) continue;
    const rows = data.evidence.filter((e) => e.source === source);
    const grid = make('div', 'profile-grid');
    panel.append(make('h2', 'detail-title', tab === 'sleep' ? 'Nightly observations' : 'Daily food log'), grid);
    for (const e of rows) grid.append(card(e, inspect));
    if (!rows.length) panel.append(make('p', '', 'No complete measurements for this period.'));
  }
  const panel = byId('tab-data');
  panel.append(make('h2', 'detail-title', 'What this profile can show'));
  for (const s of p.sources)
    panel.append(
      make(
        'p',
        'hd-card',
        s.name + ' · Through ' + longDate(s.through) + ' · ' + s.age + ' days old · ' + (s.stale ? 'Stale' : 'Current'),
      ),
    );
  panel.append(
    make('p', '', p.duplicates + ' duplicate records ignored · ' + p.overlaps + ' overlapping records resolved.'),
  );
  for (const [title, items] of [
    ['Available now', p.available],
    ['Missing inputs', p.missing],
  ]) {
    const list = make('ul');
    items.forEach((x) => list.append(make('li', '', x)));
    panel.append(make('h3', '', title), list);
  }
}

export function mount(pack, openDialog) {
  const { profile, data } = pack;
  const rows = data.evidence;
  const display = (e) => {
    const records = explanation(e, pack);
    openDialog(
      e.label,
      [
        ['Mean', mean(e) + ' ' + e.unit],
        ['Field', e.source + '.' + e.field],
        ['Rule', rule(e)],
      ],
      records,
      true,
    );
  };
  const overview = byId('tab-overview');
  if (profile) {
    const label = profile.fictional ? 'Fictional profile · Local only' : 'Local profile · Private';
    document.querySelector('.edition span').textContent = label;
    byId('source-dialog').querySelector('strong').textContent = label;
    document.title = 'Health dashboard · Local profile';
    overview.append(make('section'));
    overview.lastChild.id = 'ov-now';
    profileTabs(pack, display);
  }
  const box = byId('ov-now');
  const end = profile?.asOf ?? data.assessments.find((r) => r.id === 'build').refreshed;
  const ordered = ['satfat', 'steps', 'sodium', 'sleep_total', 'fiber', 'protein_kg']
    .map((id) => rows.find((r) => r.id === id))
    .filter(Boolean);
  const missed = ordered.filter((e) => e.status === 'missed');
  const chosen = missed.length
    ? missed.slice(0, 3)
    : profile
      ? rows
          .slice()
          .sort(
            (a, b) =>
              Number(!!b.op) - Number(!!a.op) || Number(b.id === 'sleep_total') - Number(a.id === 'sleep_total'),
          )
          .slice(0, 3)
      : [];
  const caption = byId('edition-caption');
  caption.append(
    '28 days ending ',
    profile ? longDate(end) : mark('assessments', 'refreshed', 'id=build', longDate(end)),
    '  ·  ' + rows.length + ' measures  ·  ' + (profile ? profile.sources.length : data.freshness.length) + ' sources',
  );
  const heading = make('div', 'spread review-heading');
  const title = missed.length
    ? missed.length + (missed.length === 1 ? ' target to review' : ' targets to review')
    : rows.some((e) => e.op)
      ? 'No targets flagged for review'
      : 'Your available trends';
  heading.append(make('h2', '', title));
  if (!profile) heading.append(link('Check source quality ↗', 'data'));
  else heading.append(link('Available and missing data ↗', 'tab-data'));
  box.append(heading);
  if (profile) {
    for (const s of profile.sources.filter((s) => s.stale))
      box.append(
        make(
          'p',
          'verdict',
          s.name +
            ' export is ' +
            s.age +
            ' days old. It supplies ' +
            s.selected +
            (s.selected === 1 ? ' record.' : ' records.') +
            ' Check Data for the other sources.',
        ),
      );
    if (!rows.some((e) => e.op))
      box.append(make('p', 'hd-sub', 'No personal targets set. A comparison appears after 63 days of earlier data.'));
  }
  if (chosen.length) {
    const cards = make('div', 'review-cards' + (chosen.length === 1 ? ' single' : ''));
    cards.append(card(chosen[0], display, false, true));
    if (chosen.length > 1) {
      const side = make('div', 'side-results');
      chosen.slice(1).forEach((e) => side.append(card(e, display, true, true)));
      cards.append(side);
    }
    box.append(cards);
  }
  if (!profile && !missed.length)
    box.append(make('p', 'hd-sub', 'No eligible target was missed. Measures with too few days remain undecided.'));
  if (!rows.length) box.append(make('p', '', 'No eligible measurements. See Data for missing inputs.'));
  const note = make('div', 'review-note');
  if (missed.length)
    note.append(
      make('strong', '', 'Recheck ' + longDate(back(end, -7)) + '  ·  '),
      'Compare the rolling mean after seven more days. ',
    );
  note.append('Tap a bar or use the arrow keys. Gray marks a gap. ');
  if (rows.some((e) => e.op)) note.append('Amber marks days outside the target. The average determines the verdict. ');
  if (chosen.length) note.append(link('Link to ' + chosen[0].label.toLowerCase(), 'review-' + chosen[0].id));
  box.append(note);
  if (!profile) experiment(box);
  box.append(make('h2', 'detail-title', 'The 28-day record'));
  const refresh = make('p', 'hd-sub');
  refresh.append(
    'Through ',
    profile ? longDate(end) : mark('assessments', 'refreshed', 'id=build', longDate(end)),
    '. Select a measure to see its source. Verdicts require 20 days. Comparisons use the preceding 90 days, with at least 63 observations.',
  );
  box.append(refresh);
  const main = profile ? rows : ordered;
  if (main.length) ledger(box, main, display);
  if (!profile) {
    const others = rows.filter((e) => !ordered.includes(e));
    const more = make('details', 'review-fold');
    more.append(make('summary', '', 'Show ' + others.length + ' more measures without targets'));
    ledger(more, others, display);
    box.append(
      more,
      make(
        'p',
        'review-note',
        'Missed targets appear in the table order above, up to three at a time. These are example goals. No clinical priority is implied. Modeled associations and illustrative reports do not affect this list.',
      ),
    );
    for (const section of document.querySelectorAll('[role=tabpanel]:not(#tab-overview):not(#tab-data):not(#tab-ask)')) {
      section.prepend(
        make(
          'p',
          'review-note report-note',
          'Daily records and computed averages appear alongside illustrative models, routines and report notes. Only the measured daily series inform the Overview targets.',
        ),
      );
    }
  }
  return (source, row, field) => {
    const e = rows.find(
      (r) =>
        (source === 'evidence' && r.id === row?.id) ||
        (source === 'gates' && field === 'last28_mean' && r.id === row?.id) ||
        (source === 'assessments' && field === 'l4w' && r.assessment === row?.id) ||
        (source === 'nutrient_sources' &&
          row?.id === 'sum_l4w' &&
          r.field === (field === 'sfa_g' ? 'satfat_g' : field)),
    );
    if (e) display(e);
    return !!e;
  };
}
